const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const maximumReceipts = 30;

async function body(request) {
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size <= 8192) chunks.push(chunk);
  }
  if (size > 8192) return null;
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { return null; }
}

export function createReceiptEndpoint() {
  let note = {text:'Waiting for action.', revision:1};
  const receipts = new Map();

  return async (request, response) => {
    const url = new URL(request.url, 'http://127.0.0.1');
    const reply = (status, data) => response.writeHead(status, {
      'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',
    }).end(JSON.stringify(data));

    if (request.method === 'GET' && url.pathname === '/api/receipted-note/receipt') {
      const id = url.searchParams.get('id');
      if (id === null || !idPattern.test(id) || url.searchParams.getAll('id').length !== 1) {
        return reply(400,{error:'invalid_operation_id'});
      }
      const receipt = receipts.get(id);
      return receipt ? reply(200,{receipt:{...receipt.saved,id},current:note}) : reply(404,{error:'receipt_not_found'});
    }
    if (url.pathname !== '/api/receipted-note') return reply(404,{error:'not_found'});
    if (request.method === 'GET') return reply(200,note);
    if (request.method !== 'POST') return reply(405,{error:'method_not_allowed'});
    if (request.headers['content-type']?.split(';')[0] !== 'application/json') {
      return reply(415,{error:'json_required'});
    }

    const edit = await body(request);
    if (!edit || typeof edit.id !== 'string' || !idPattern.test(edit.id) ||
        !Number.isSafeInteger(edit.baseRevision) || edit.baseRevision < 1 ||
        typeof edit.text !== 'string' || !edit.text.trim() || edit.text.length > 2000) {
      return reply(400,{error:'invalid_edit'});
    }
    const previous = receipts.get(edit.id);
    if (previous) {
      if (previous.base !== edit.baseRevision || previous.saved.text !== edit.text) {
        return reply(409,{error:'operation_id_reused'});
      }
      return reply(200,{receipt:{...previous.saved,id:edit.id},current:note});
    }
    if (edit.baseRevision !== note.revision) return reply(412,{error:'revision_changed',current:note});
    // No eviction during this bounded exercise: removing a receipt changes replay guarantees.
    if (receipts.size >= maximumReceipts) return reply(503,{error:'fixture_capacity'});
    note = {text:edit.text,revision:note.revision+1};
    receipts.set(edit.id,{base:edit.baseRevision,saved:note});
    if (request.headers['x-training-drop-reply'] === '1') {
      // Begin but do not complete the response after the operation has been recorded.
      response.writeHead(200, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
      response.write('{"receipt":', () => response.destroy());
      return;
    }
    return reply(200,{receipt:{...note,id:edit.id},current:note});
  };
}
