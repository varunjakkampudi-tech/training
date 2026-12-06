import { createReadStream } from 'node:fs';
import { open, rename, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

/**
 * Stream immutable bytes to a private sibling, then publish by renaming.
 * Only call with trusted paths in a directory controlled by one writer.
 * onProgress observes bytes read into the pipe, not bytes on stable storage.
 */
export async function publishFileExport(sourcePath, outputPath, { signal, onProgress } = {}) {
  if (resolve(sourcePath) === resolve(outputPath)) {
    throw new TypeError('Use separate input and output paths.');
  }
  signal?.throwIfAborted();

  const temporaryPath = join(dirname(outputPath), `.export-${randomUUID()}.part`);
  // Track ownership only after exclusive creation; do not remove a colliding file.
  const handle = await open(temporaryPath, 'wx', 0o600);
  let bytesRead = 0;
  try {
    const counter = new Transform({
      transform(chunk, _encoding, callback) {
        try {
          bytesRead += chunk.length;
          onProgress?.(bytesRead);
          callback(null, chunk);
        } catch (error) {
          callback(error);
        }
      },
    });
    await pipeline(createReadStream(sourcePath), counter, handle.createWriteStream(), { signal });
    signal?.throwIfAborted(); // Cancellation boundary; rename itself cannot be canceled.
    await rename(temporaryPath, outputPath);
    return { bytesPublished: bytesRead };
  } catch (exportError) {
    const failures = [exportError];
    // Normally pipeline has already closed the writer. Cover setup errors as well.
    try {
      await handle.close();
    } catch (closeError) {
      failures.push(closeError);
    }
    try {
      await unlink(temporaryPath);
    } catch (unlinkError) {
      if (unlinkError.code !== 'ENOENT') failures.push(unlinkError);
    }
    if (failures.length > 1) {
      throw new AggregateError(failures, 'Export failed and temporary-file cleanup was incomplete.');
    }
    throw exportError;
  }
}
