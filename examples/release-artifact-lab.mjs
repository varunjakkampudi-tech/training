import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, rename, rmdir, unlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const prefix = 'training-release-lab-';
const modes = ['healthy', 'tampered', 'staging-fail', 'rollback', 'schema-block'];
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const matches = (bytes, expected) => digest(bytes) === expected;
const artifact = data => {
  const bytes = Buffer.from(JSON.stringify(data), 'utf8');
  return { bytes, sha256: digest(bytes) };
};

async function serveHealth(readActive) {
  let staging = null;
  const server = createServer(async (request, response) => {
    if (request.method !== 'GET' ||
        !['/staging/ready', '/production/ready'].includes(request.url)) {
      response.writeHead(404).end();
      return;
    }
    const phase = request.url === '/staging/ready' ? 'staging' : 'production';
    try {
      const selected = phase === 'staging' ? staging : await readActive();
      const ready = selected?.data[phase];
      const headers = { 'Content-Type': 'application/json' };
      if (!ready) headers['Retry-After'] = '1';
      response.writeHead(ready ? 200 : 503, headers)
        .end(JSON.stringify({ digest: selected?.sha256 ?? null }));
    } catch {
      response.writeHead(503, { 'Content-Type': 'application/json' })
        .end(JSON.stringify({ digest: null }));
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port;
  return {
    async probe(release, stage, check, onProbe) {
      if (stage === 'staging') staging = release;
      const reply = await fetch(url + '/' + stage + '/ready', { signal: AbortSignal.timeout(3000) });
      const body = await reply.json();
      assert.equal(body.digest, release.sha256, 'probe hit a different release');
      onProbe?.({ check, status: reply.status, digest: body.digest, retryAfter: reply.headers.get('retry-after') });
      return reply.status;
    },
    close: () => new Promise((done, fail) => server.close(error => error ? fail(error) : done())),
  };
}

export async function runArtifactLab(mode = 'rollback', { onProbe } = {}) {
  if (!modes.includes(mode)) throw new RangeError('Choose a documented lab mode.');
  const parent = resolve(tmpdir());
  const directory = await mkdtemp(join(parent, prefix));
  const files = ['previous.json', 'candidate.json', 'current', 'current.next'];
  let server;
  try {
    const previous = artifact({ label: 'stable', compatibleSchemas: [1], staging: true, production: true });
    const candidate = artifact({ label: 'candidate', compatibleSchemas: [1, 2],
      staging: mode !== 'staging-fail', production: mode === 'healthy' });
    await writeFile(join(directory, 'previous.json'), previous.bytes, { flag: 'wx' });
    await writeFile(join(directory, 'candidate.json'),
      mode === 'tampered' ? Buffer.concat([candidate.bytes, Buffer.from('\n')]) : candidate.bytes,
      { flag: 'wx' });
    await writeFile(join(directory, 'current'), previous.sha256, { flag: 'wx' });
    async function load(file, expected) {
      const bytes = await readFile(join(directory, file));
      return matches(bytes, expected) ? { sha256: expected, data: JSON.parse(bytes.toString('utf8')) } : null;
    }
    const current = () => readFile(join(directory, 'current'), 'utf8');
    async function activate(release) {
      await writeFile(join(directory, 'current.next'), release.sha256, { flag: 'wx' });
      await rename(join(directory, 'current.next'), join(directory, 'current'));
    }
    const stable = await load('previous.json', previous.sha256);
    assert.ok(stable);
    server = await serveHealth(async () => {
      const activeDigest = await current();
      // Treat the pointer as data; choose only a known filename and verify bytes again.
      if (activeDigest === previous.sha256) return load('previous.json', activeDigest);
      if (activeDigest === candidate.sha256) return load('candidate.json', activeDigest);
      return null;
    });
    const baseline = await server.probe(stable, 'production', 'baseline', onProbe);
    assert.equal(baseline, 200);
    const evidence = { baseline, previous: previous.sha256, candidate: candidate.sha256,
      staging: null, production: null, restored: null, schema: 1 };
    async function result(outcome) {
      return { ...evidence, outcome, current: await current() };
    }
    const tested = await load('candidate.json', candidate.sha256);
    if (!tested) return await result('digest-rejected');
    evidence.staging = await server.probe(tested, 'staging', 'candidate-staging', onProbe);
    if (evidence.staging !== 200) return await result('staging-rejected');

    // Stage and promotion select the same bytes. No rebuilding between checks.
    const promoted = await load('candidate.json', tested.sha256);
    assert.ok(promoted, 'candidate no longer matches the staged digest');
    await activate(promoted);
    // Model a migration already applied by another authorized step, not a real database.
    evidence.schema = mode === 'schema-block' ? 2 : 1;
    evidence.production = await server.probe(promoted, 'production', 'candidate-production', onProbe);
    if (evidence.production === 200) return await result('promoted');

    const restore = await load('previous.json', previous.sha256);
    if (!restore?.data.compatibleSchemas.includes(evidence.schema)) return await result('recovery-required');
    await activate(restore);
    evidence.restored = await server.probe(restore, 'production', 'restored', onProbe);
    assert.equal(evidence.restored, 200);
    return await result('rolled-back');
  } finally {
    try {
      if (server) await server.close();
    } finally {
      assert.ok(dirname(directory) === parent && basename(directory).startsWith(prefix),
        'refusing to clean an unexpected directory');
      for (const name of files) {
        await unlink(join(directory, name)).catch(error => { if (error.code !== 'ENOENT') throw error; });
      }
      await rmdir(directory); // Fails safely if something unexpected exists; never recursive.
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const mode of process.argv[2] ? [process.argv[2]] : modes) {
    console.log(JSON.stringify({ mode, ...await runArtifactLab(mode) }));
  }
}
