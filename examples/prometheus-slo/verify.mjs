import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';

const execute = promisify(execFile);
const expectedVersion = '3.16.0';
const executableSuffix = process.platform === 'win32' ? '.exe' : '';
const toolDir = resolve(process.argv[2] ?? '.tools/prometheus-3.16.0.windows-amd64');
const prometheus = join(toolDir, 'prometheus' + executableSuffix);
const promtool = join(toolDir, 'promtool' + executableSuffix);
const { stdout: version } = await execute(promtool, ['--version'], { timeout: 5000 });
assert.match(version, /^promtool, version 3\.16\.0(?:\s|$)/m);

const temporaryParent = await realpath(tmpdir());
const scratchPrefix = 'training-prometheus-slo-';
const scratch = await mkdtemp(join(temporaryParent, scratchPrefix));
const counts = { success: 0, error: 0 };
let failing = true;
let requestIntervalMs = 600;
let stop = false;
let child;
let childExit;
let startupError;
let traffic;
let trafficError;
let logs = '';
const app = createServer((request, response) => {
  if (request.method === 'GET' && request.url === '/checkout') {
    counts[failing ? 'error' : 'success']++;
    return response.writeHead(failing ? 503 : 200).end();
  }
  if (request.method === 'GET' && request.url === '/metrics') {
    const body = '# TYPE training_checkout_requests_total counter\n' +
      Object.entries(counts).map(([label, value]) =>
        'training_checkout_requests_total{outcome="' + label + '"} ' + value + '\n').join('');
    return response.writeHead(200, { 'Content-Type': 'text/plain; version=0.0.4' }).end(body);
  }
  return response.writeHead(404).end();
});

try {
  app.listen(0, '127.0.0.1');
  await once(app, 'listening');
  const appAddress = '127.0.0.1:' + app.address().port;
  const ruleFile = await readFile(new URL('./rules.yml', import.meta.url));
  await writeFile(join(scratch, 'rules.yml'), ruleFile, { flag: 'wx' });
  await writeFile(join(scratch, 'prometheus.yml'),
    'global:\n  scrape_interval: 1s\n  evaluation_interval: 1s\n' +
    'rule_files: [rules.yml]\nscrape_configs:\n  - job_name: training\n' +
    '    static_configs:\n      - targets: ["' + appAddress + '"]\n', { flag: 'wx' });
  await execute(promtool, ['check', 'config', 'prometheus.yml'], { cwd: scratch, timeout: 10000 });
  child = spawn(prometheus, [
    '--config.file=prometheus.yml', '--storage.tsdb.path=data',
    '--web.listen-address=127.0.0.1:0', '--log.format=json',
  ], { cwd: scratch, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  childExit = once(child, 'close').catch(error => { startupError = error; });
  child.stdout.on('data', data => { logs = (logs + data).slice(-16000); });
  child.stderr.on('data', data => { logs = (logs + data).slice(-16000); });

  const until = async (label, find, timeout = 30000, tolerateNetwork = false) => {
    const deadline = performance.now() + timeout;
    while (performance.now() < deadline) {
      if (startupError) throw startupError;
      if (trafficError) throw trafficError;
      if (child.exitCode !== null || child.signalCode !== null || child.pid === undefined) {
        throw Error('Prometheus stopped before ' + label);
      }
      let result;
      try { result = await find(); }
      catch (error) {
        if (!tolerateNetwork || !(error instanceof TypeError || error.name === 'TimeoutError')) throw error;
      }
      if (result) return result;
      await sleep(100);
    }
    throw Error('Timed out awaiting ' + label);
  };
  const address = await until('Prometheus bound address', () => {
    for (const line of logs.split(/\r?\n/)) {
      try {
        const event = JSON.parse(line);
        if (event.msg === 'Listening on' && /^127\.0\.0\.1:[1-9]\d*$/.test(event.address)) return event.address;
      } catch { /* A chunk can finish in the middle of a log record. */ }
    }
  });
  const http = 'http://' + address;
  const api = async endpoint => {
    const response = await fetch(http + '/api/v1/' + endpoint, { signal: AbortSignal.timeout(2500) });
    if (!response.ok) {
      if (response.status === 503) return null; // TSDB not ready yet.
      throw Error('Prometheus API returned ' + response.status);
    }
    const body = await response.json();
    assert.equal(body.status, 'success');
    return body.data;
  };
  const build = await until('Prometheus API readiness', () => api('status/buildinfo'), 20000, true);
  assert.equal(build.version, expectedVersion);
  const query = async expr => {
    const data = await api('query?' + new URLSearchParams({ query: expr }));
    return data?.result.length === 1 ? Number(data.result[0].value[1]) : NaN;
  };
  const observation = async () => {
    const result = await api('rules?type=alert');
    const rule = result?.groups.flatMap(group => group.rules).find(rule => rule.name === 'CheckoutErrorBudgetBurn');
    if (!rule || rule.health === 'unknown') return null; // No evaluation yet.
    assert.equal(rule.health, 'ok');
    return { state: rule.state,
      short: await query('training:checkout_error_ratio:4s'),
      long: await query('training:checkout_error_ratio:10s'),
      requestsPerSecond: await query('training:checkout_request_rate:4s') };
  };
  const started = performance.now();
  const state = (label, wanted, check) => until(label, async () => {
    const result = await observation();
    return result?.state === wanted && check(result) ? { label, elapsedMs: Math.round(performance.now() - started), ...result } : null;
  });
  const active = result => result.short > 0.20 && result.long > 0.20 && result.requestsPerSecond >= 3;
  const healthy = result => result.short === 0 && result.long === 0 && result.requestsPerSecond >= 3;
  const evidence = [];
  // Real HTTP traffic, not preloaded Prometheus series or direct writes to the counters.
  traffic = (async () => {
    while (!stop) {
      const response = await fetch('http://' + appAddress + '/checkout', { signal: AbortSignal.timeout(2000) });
      assert.ok([200, 503].includes(response.status));
      await response.arrayBuffer();
      await sleep(requestIntervalMs);
    }
  })().catch(error => { trafficError = error; });
  evidence.push(await state('high error ratio below the traffic floor', 'inactive', result =>
    result.short > 0.20 && result.long > 0.20 &&
    result.requestsPerSecond > 0 && result.requestsPerSecond < 3));
  failing = false;
  requestIntervalMs = 100;
  evidence.push(await state('healthy baseline', 'inactive', healthy));
  failing = true;
  evidence.push(await state('both windows above threshold', 'pending', active));
  evidence.push(await state('sustained burn', 'firing', active));
  failing = false;
  evidence.push(await state('both windows flushed failures', 'inactive', healthy));
  assert.ok(counts.success > 0 && counts.error > 0);
  console.log(JSON.stringify({ prometheus: build.version, alert: 'CheckoutErrorBudgetBurn',
    objective: 0.90, budgetBurnThreshold: 2, counts, evidence }, null, 2));
} catch (error) {
  console.error(logs);
  throw error;
} finally {
  stop = true;
  try {
    await traffic;
    if (child && child.exitCode === null && child.signalCode === null) child.kill();
    await childExit;
    if (app.listening) await new Promise(resolve => app.close(resolve));
  } finally {
    const verified = await realpath(scratch);
    assert.ok(verified === scratch && dirname(verified) === temporaryParent &&
      basename(verified).startsWith(scratchPrefix), 'unsafe scratch cleanup path');
    await rm(scratch, { recursive: true, force: true, maxRetries: 4, retryDelay: 150 });
  }
}
