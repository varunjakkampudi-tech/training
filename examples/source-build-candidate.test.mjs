import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');

function readCandidate(port) {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path: '/candidate' }, (res) => {
      const pieces = [];
      res.on('data', (piece) => pieces.push(piece));
      res.on('error', reject);
      res.on('end', () => resolve({ status: res.statusCode, source: res.headers['x-source-commit'], bytes: Buffer.concat(pieces) }));
    });
    req.setTimeout(3000, () => req.destroy(new Error('Candidate request timed out')));
    req.on('error', reject);
    req.end();
  });
}

test('a committed recipe and source identify the exact candidate handed over HTTP', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'training-source-build-'));
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.toUpperCase().startsWith('GIT_')));
  Object.assign(env, { GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: join(dir, 'isolated-git-config') });
  const git = (...args) => execFileSync('git', args, { cwd: dir, env, timeout: 5000 });
  const write = (file, data) => writeFileSync(join(dir, file), data, 'utf8');
  const build = (revision) => {
    const recipe = JSON.parse(git('show', revision + ':build-input.json').toString('utf8'));
    const source = git('show', revision + ':message.txt').toString('utf8').trimEnd();
    return Buffer.from(recipe.prefix + source + '\n');
  };
  let server;
  try {
    git('init', '--quiet');
    git('config', 'user.name', 'Local training fixture');
    git('config', 'user.email', 'fixture@example.invalid');
    git('config', 'core.hooksPath', join(dir, 'unused-hooks'));
    git('config', 'core.autocrlf', 'false');
    git('config', 'commit.gpgsign', 'false');
    write('build-input.json', '{"prefix":"release: "}\n');
    write('message.txt', 'ready\n');
    git('add', '--', 'build-input.json', 'message.txt');
    git('commit', '--quiet', '-m', 'Synthetic release inputs');
    const revision = git('rev-parse', 'HEAD').toString('utf8').trim();
    const candidate = build(revision);
    assert.equal(candidate.toString('utf8'), 'release: ready\n');
    const expected = digest(candidate);
    write('build-input.json', '{"prefix":"uncommitted: "}\n');
    write('message.txt', 'uncommitted\n');
    assert.equal(digest(build(revision)), expected, 'both inputs must come from the commit, not the worktree');

    let served = candidate;
    server = createServer((req, res) => {
      if (req.method !== 'GET' || req.url !== '/candidate') {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, { 'content-type': 'application/octet-stream', 'x-source-commit': revision });
      res.end(served);
    });
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const assertCandidate = ({ status, source, bytes }) => {
      assert.equal(status, 200);
      assert.equal(source, revision);
      assert.equal(digest(bytes), expected, 'served bytes do not match the built candidate');
    };
    assertCandidate(await readCandidate(server.address().port));
    served = Buffer.from('release: substituted\n');
    const substitution = await readCandidate(server.address().port);
    assert.throws(() => assertCandidate(substitution), /served bytes do not match/);
  } finally {
    try {
      if (server?.listening) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
    }
  }
});
