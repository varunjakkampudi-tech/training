import React, {useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';

const url = '/api/receipted-note';
const isNote = note => typeof note?.text === 'string' && Number.isSafeInteger(note.revision);

function App() {
  const [base,setBase] = useState(null);
  const [text,setText] = useState('');
  const [unknown,setUnknown] = useState(null);
  const [priorReceipt,setPriorReceipt] = useState(null);
  const [busy,setBusy] = useState(false);
  const [status,setStatus] = useState('Loading note.');
  const [drop,setDrop] = useState(true);
  const locked = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(url,{signal:controller.signal});
        const note = await response.json();
        if (!response.ok || !isNote(note)) throw new Error('Invalid note');
        setBase(note);
        setText(note.text);
        setStatus('Ready to edit.');
      } catch {
        if (!controller.signal.aborted) setStatus('Could not load note. Reload to try again.');
      }
    }
    void load();
    return () => controller.abort();
  },[]);

  async function accept(response, edit) {
    if (!response.ok) throw new Error('The receipt is not confirmed');
    const {receipt,current} = await response.json();
    if (!isNote(receipt) || !isNote(current) || receipt.id !== edit.id || receipt.text !== edit.text ||
        receipt.revision !== edit.baseRevision + 1 || current.revision < receipt.revision) {
      throw new Error('Invalid receipt');
    }
    setBase(current);
    setText(current.text);
    setUnknown(null);
    setPriorReceipt(current.revision === receipt.revision ? null : receipt);
    setStatus(current.revision === receipt.revision ? 'Confirmed saved revision ' + receipt.revision + '.'
      : 'Your save was applied at revision ' + receipt.revision + '; showing current revision ' + current.revision + '.');
  }

  async function perform(edit, reconcile) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    try {
      if (reconcile) {
        const response = await fetch(url + '/receipt?' + new URLSearchParams({id:edit.id}),
          {signal:AbortSignal.timeout(2000)});
        if (response.status === 404) {
          setStatus('No receipt found. The save is still uncertain; your draft has not been overwritten.');
        } else {
          await accept(response,edit);
        }
      } else {
        const response = await fetch(url,{
          method:'POST',
          headers:{'Content-Type':'application/json',...(drop ? {'X-Training-Drop-Reply':'1'} : {})},
          body:JSON.stringify(edit),
          signal:AbortSignal.timeout(2000),
        });
        if (response.status === 412) {
          setStatus('The server has a newer note. This save was not applied. Copy your text before reloading.');
          setUnknown({...edit,conflict:true});
        } else {
          await accept(response,edit);
        }
      }
    } catch {
      setUnknown(edit);
      setStatus('Save not confirmed. Your text is retained; no write was retried.');
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  return <main>
    <h1>Recover a save after a lost reply</h1>
    {base && <>
      <p>Current revision: {base.revision}</p>
      <label htmlFor="receipt-note">Draft note</label>
      <textarea id="receipt-note" value={text} maxLength={2000} rows={6}
        readOnly={!!unknown || busy} onChange={event => setText(event.target.value)} />
      <label><input type="checkbox" checked={drop} disabled={!!unknown || busy}
        onChange={event => setDrop(event.target.checked)} /> Simulate a lost reply on save</label>
      <p><button type="button" disabled={!!unknown || busy || !text.trim() || text === base.text}
        onClick={() => void perform({id:crypto.randomUUID(),baseRevision:base.revision,text},false)}>Save note</button>
      {unknown && !unknown.conflict && <button type="button" disabled={busy}
        onClick={() => void perform(unknown,true)}>Check saved receipt</button>}</p>
    </>}
    <p role="status">{status}</p>
    {priorReceipt && <details><summary>Show my confirmed revision {priorReceipt.revision}</summary>
      <blockquote>{priorReceipt.text}</blockquote></details>}
  </main>;
}

createRoot(document.getElementById('root')).render(<App />);
