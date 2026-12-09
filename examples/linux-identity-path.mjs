import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

assert.equal(process.platform, 'linux', 'Run inside the isolated Linux fixture');
assert.equal(process.getuid(), 0, 'Fixture setup needs container root');
const dir = mkdtempSync('/tmp/training-linux-');
const file = join(dir, 'runbook.txt');
const worker = `
  const fs = require('node:fs');
  try {
    const body = fs.readFileSync(process.argv[1], 'utf8');
    let listError;
    try { fs.readdirSync(require('node:path').dirname(process.argv[1])); }
    catch (error) { listError = error.code; }
    console.log(JSON.stringify({ uid: process.getuid(), gid: process.getgid(), listError,
      pid: process.pid, procPid: Number(fs.readFileSync('/proc/self/status', 'utf8').match(/^Pid:\\s+(\\d+)/m)[1]),
      body }));
  } catch (error) {
    console.log(JSON.stringify({ uid: process.getuid(), gid: process.getgid(), code: error.code }));
  }
`;

function readAsService() {
  const result = spawnSync(process.execPath, ['-e', worker, file], {
    uid: 1000, gid: 1000, encoding: 'utf8', timeout: 5000,
    env: { PATH: '/usr/bin:/bin' },
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  const observation = JSON.parse(result.stdout);
  assert.equal(observation.uid, 1000);
  assert.equal(observation.gid, 1000);
  return observation;
}

try {
  writeFileSync(file, 'synthetic runbook\n', { mode: 0o644 });
  chmodSync(file, 0o644);
  chmodSync(dir, 0o744);
  assert.equal(readAsService().code, 'EACCES', 'A readable file is hidden behind a non-searchable parent');
  chmodSync(dir, 0o711);
  const seen = readAsService();
  assert.equal(seen.body, 'synthetic runbook\n');
  assert.equal(seen.listError, 'EACCES', 'Search is not directory listing permission');
  assert.ok(seen.pid > 0);
  assert.equal(seen.procPid, seen.pid);
  chmodSync(file, 0o600);
  assert.equal(readAsService().code, 'EACCES', 'A searchable parent does not override the file mode');
  console.log('PASS: service identity, parent traversal, file access and current Linux PID');
} finally {
  rmSync(dir, { recursive: true });
}
