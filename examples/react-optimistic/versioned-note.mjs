const maximumBytes = 8192;

function respond(response, status, value, etag) {
  const base = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  response.writeHead(status, etag ? { ...base, ETag: etag } : base).end(JSON.stringify(value));
}

function requestBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    request.on('data', (chunk) => {
      size += chunk.length;
      if (size > maximumBytes) {
        const failure = new Error('Body too large.');
        failure.status = 413;
        reject(failure);
        return; // The request keeps draining, but no additional bytes are retained.
      }
      chunks.push(chunk);
    });
    request.once('end', () => {
      if (size > maximumBytes) return;
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(Object.assign(new Error('Invalid JSON.'), { status: 400 }));
      }
    });
    request.once('error', reject);
    request.once('aborted', () => reject(new Error('Client disconnected.')));
  });
}

/** Isolated, synthetic, in-memory store; reset on server start. */
export function createNoteEndpoint(initialText = 'Waiting for receipt.') {
  let note = { text: initialText, revision: 1 };
  const currentTag = () => '"note-' + note.revision + '"';

  return async function handleNote(request, response) {
    if (request.method === 'GET') return respond(response, 200, note, currentTag());
    if (request.method !== 'PUT') return respond(response, 405, { error: 'Use GET or PUT.' });
    const match = request.headers['if-match'];
    if (!match) return respond(response, 428, { error: 'Supply the observed note version.' });
    if (request.headers['content-type']?.split(';')[0]?.trim() !== 'application/json') {
      return respond(response, 415, { error: 'Send JSON.' });
    }

    let edit;
    try {
      edit = await requestBody(request);
    } catch (error) {
      if (request.aborted || response.destroyed) return;
      return respond(response, error.status ?? 400, { error: 'Could not read the note.' });
    }
    if (!edit || typeof edit.text !== 'string' || edit.text.length > 2000) {
      return respond(response, 400, { error: 'Expected a note of up to 2000 characters.' });
    }

    // No await between comparing the live revision and replacing it.
    // A production implementation also needs an atomic comparison in its data store.
    if (match !== currentTag()) return respond(response, 412, note, currentTag());
    note = { text: edit.text, revision: note.revision + 1 };
    return respond(response, 200, note, currentTag());
  };
}
