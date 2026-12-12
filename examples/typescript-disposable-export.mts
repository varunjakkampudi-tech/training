// Compile with tsc and run the emitted .mjs. Only uses a new temporary directory.
import assert from 'node:assert/strict';
import {access, mkdtemp, open, rm} from 'node:fs/promises';
import type {FileHandle} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

type Scenario = 'return' | 'acquisition-fails' | 'write-and-cleanup-fail';

function releaseFile(handle: FileHandle, trace: string[], failure?: Error): AsyncDisposable & {handle: FileHandle} {
  return {
    handle,
    async [Symbol.asyncDispose]() {
      await handle[Symbol.asyncDispose]();
      trace.push('file closed');
      if (failure) throw failure; // A controlled cleanup failure after closing the actual file.
    },
  };
}

async function simulateExport(scenario: Scenario) {
  const dir = await mkdtemp(join(tmpdir(), 'training-ts-export-'));
  const trace: string[] = [];
  const bodyError = new Error('export rejected');
  const closeError = new Error('cleanup reporting failed');
  let observedHandle: FileHandle | undefined;

  async function write() {
    await using workspace = {
      path: dir,
      async [Symbol.asyncDispose]() {
        await rm(dir, {recursive: true, force: true});
        trace.push('directory removed');
      },
    };
    const handle = await open(join(workspace.path, 'report.txt'), 'wx');
    await using file = releaseFile(handle, trace,
      scenario === 'write-and-cleanup-fail' ? closeError : undefined);
    observedHandle = file.handle;
    await file.handle.writeFile('synthetic export\n');

    if (scenario === 'acquisition-fails') {
      // This open rejects before a second handle is registered.
      await using unavailable = await open(join(workspace.path, 'absent.txt'), 'r');
      throw new Error(`unexpectedly acquired the second file: fd ${unavailable.fd}`);
    }
    if (scenario === 'write-and-cleanup-fail') throw bodyError;
    return 'written';
  }

  if (scenario === 'return') {
    assert.equal(await write(), 'written');
  } else if (scenario === 'acquisition-fails') {
    await assert.rejects(write, {code: 'ENOENT'});
  } else {
    await assert.rejects(write, (failure: unknown) =>
      failure instanceof Error &&
      failure.name === 'SuppressedError' &&
      'error' in failure && failure.error === closeError &&
      'suppressed' in failure && failure.suppressed === bodyError,
    );
  }
  assert.ok(observedHandle);
  await assert.rejects(observedHandle.stat(), {code: 'EBADF'});
  await assert.rejects(access(dir), {code: 'ENOENT'});
  assert.deepEqual(trace, ['file closed', 'directory removed']);
  console.log(`PASS: ${scenario}; ${trace.join(' → ')}`);
}

await simulateExport('return');
await simulateExport('acquisition-fails');
await simulateExport('write-and-cleanup-fail');
