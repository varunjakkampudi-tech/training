import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';

async function readNote(response) {
  const tag = response.headers.get('ETag');
  const note = await response.json();
  if (!tag || !Number.isSafeInteger(note?.revision) || typeof note.text !== 'string') {
    throw new Error('The server did not return a versioned note.');
  }
  return { ...note, tag };
}

function App() {
  const [base, setBase] = useState(null);
  const [text, setText] = useState('');
  const [conflict, setConflict] = useState(null);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('Loading the shared note.');
  const inFlight = useRef(false);
  const editor = useRef(null);

  useEffect(() => {
    const lifetime = new AbortController();
    async function load() {
      try {
        const response = await fetch('/api/versioned-note', { signal: lifetime.signal });
        if (!response.ok) throw new Error('Load failed.');
        const note = await readNote(response);
        if (lifetime.signal.aborted) return;
        setBase(note);
        setText(note.text);
        setStatus('Ready to edit.');
      } catch {
        if (!lifetime.signal.aborted) setStatus('Could not load the note. Reload to try again.');
      }
    }
    void load();
    return () => lifetime.abort();
  }, []);

  async function save(event) {
    event.preventDefault();
    if (!base || conflict || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setStatus('Saving against revision ' + base.revision + '.');
    try {
      const response = await fetch('/api/versioned-note', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'If-Match': base.tag },
        body: JSON.stringify({ text }),
      });
      if (response.status === 412) {
        const latest = await readNote(response);
        setConflict(latest);
        setStatus('Someone saved a newer revision. Your edit is still in this editor.');
      } else if (response.ok) {
        const saved = await readNote(response);
        setBase(saved);
        setText(saved.text);
        setStatus('Saved revision ' + saved.revision + '.');
      } else {
        setStatus('The server rejected this save. Your edit is still here.');
      }
    } catch {
      setStatus('The result is uncertain. Your edit is still here; no automatic retry was sent.');
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  function review(keepEdit) {
    setBase(conflict);
    if (!keepEdit) setText(conflict.text);
    setConflict(null);
    setStatus(keepEdit ? 'Edit kept against the reviewed revision. Press Save to submit.'
      : 'Using the current server copy. Nothing was written.');
    editor.current?.focus();
  }

  return <main>
    <h1>Saving a note without overwriting newer work</h1>
    <p>Two editors share one synthetic note on this loopback server.</p>
    {base && <form onSubmit={save}>
      <p>Editing against revision {base.revision}.</p>
      <label htmlFor="versioned-note">Note text</label>
      <textarea ref={editor} id="versioned-note" rows={6} maxLength={2000}
        readOnly={saving} value={text} onChange={event => setText(event.target.value)} />
      <button type="submit" disabled={saving || !!conflict || text === base.text}>Save note</button>
    </form>}
    <p role="status">{status}</p>
    {conflict && <section aria-labelledby="conflict-heading">
      <h2 id="conflict-heading">Review server revision {conflict.revision}</h2>
      <blockquote>{conflict.text}</blockquote>
      <button type="button" onClick={() => review(true)}>Keep my edit for review</button>
      <button type="button" onClick={() => review(false)}>Use the server copy</button>
    </section>}
  </main>;
}

createRoot(document.getElementById('root')).render(<App />);
