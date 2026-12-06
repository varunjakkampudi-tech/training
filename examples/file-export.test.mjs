import assert from 'node:assert/strict';
import { readdirSync, statSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { publishFileExport } from './file-export.mjs';

async function fixture(t, bytes = Buffer.alloc(512 * 1024, 0x7a)) {
  const directory = await mkdtemp(join(tmpdir(), 'training-file-export-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const source = join(directory, 'source.bin');
  const output = join(directory, 'published.bin');
  await writeFile(source, bytes);
  return { directory, source, output, bytes };
}

async function assertNoPartialFiles(directory) {
  assert.deepEqual((await readdir(directory)).filter((name) => name.startsWith('.export-')), []);
}

test('publishes exact file bytes and replaces a prior result only on success', async (t) => {
  const bytes = Buffer.alloc(512 * 1024);
  for (let i = 0; i < bytes.length; i++) bytes[i] = (i + (i >> 16)) % 251;
  const { directory, source, output } = await fixture(t, bytes);
  await writeFile(output, 'last successful export');
  assert.deepEqual(await publishFileExport(source, output), { bytesPublished: bytes.length });
  assert.deepEqual(await readFile(output), bytes);
  await assertNoPartialFiles(directory);
});

test('cancels after reading part of a real file and preserves the prior export', async (t) => {
  const { directory, source, output, bytes } = await fixture(t);
  await writeFile(output, 'prior export');
  const controller = new AbortController();
  let observed = 0;
  let stagedBytes = 0;
  await assert.rejects(publishFileExport(source, output, {
    signal: controller.signal,
    onProgress(read) {
      const stagedName = readdirSync(directory).find((name) => name.startsWith('.export-'));
      if (!stagedName) return;
      stagedBytes = statSync(join(directory, stagedName)).size;
      if (stagedBytes === 0) return;
      observed = read;
      controller.abort();
    },
  }), { name: 'AbortError' });
  assert.ok(0 < stagedBytes && stagedBytes <= observed && observed < bytes.length);
  assert.equal(await readFile(output, 'utf8'), 'prior export');
  await assertNoPartialFiles(directory);
});

test('cleans a staged file when the final rename fails', async (t) => {
  const { directory, source, output } = await fixture(t);
  await mkdir(output); // A file cannot be renamed over this directory.
  const sentinel = join(output, 'keep');
  await writeFile(sentinel, 'retained');
  await assert.rejects(publishFileExport(source, output));
  assert.equal((await stat(output)).isDirectory(), true);
  assert.equal(await readFile(sentinel, 'utf8'), 'retained');
  await assertNoPartialFiles(directory);
});

test('source-open failure does not publish a file', async (t) => {
  const { directory, source, output } = await fixture(t);
  await rm(source);
  await assert.rejects(publishFileExport(source, output), { code: 'ENOENT' });
  assert.deepEqual(await readdir(directory), []);
});

test('already aborted work creates no output', async (t) => {
  const { directory, source, output } = await fixture(t);
  await assert.rejects(publishFileExport(source, output, { signal: AbortSignal.abort() }), {
    name: 'AbortError',
  });
  assert.deepEqual(await readdir(directory), ['source.bin']);
});

test('publishes an intentionally empty file without treating it as an error', async (t) => {
  const { directory, source, output } = await fixture(t, Buffer.alloc(0));
  assert.deepEqual(await publishFileExport(source, output), { bytesPublished: 0 });
  assert.equal((await stat(output)).size, 0);
  await assertNoPartialFiles(directory);
});

test('rejects identical input and output paths without mutating the source', async (t) => {
  const { directory, source, bytes } = await fixture(t);
  await assert.rejects(publishFileExport(source, source), TypeError);
  assert.deepEqual(await readFile(source), bytes);
  await assertNoPartialFiles(directory);
});
