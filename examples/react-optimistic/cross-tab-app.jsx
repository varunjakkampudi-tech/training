import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';

const prefix = 'training:cross-tab:refund:v1:';
const delay = 500;
const max = 240;

function createBoard(host, owner) {
  const listeners = new Set();
  const changed = () => listeners.forEach((listener) => listener());
  const fromWindow = (event) => {
    if (event.key === null || event.key.startsWith(prefix)) changed();
  };
  return {
    subscribe(listener) {
      listeners.add(listener);
      if (listeners.size === 1) host.addEventListener('storage', fromWindow);
      return () => {
        listeners.delete(listener);
        if (!listeners.size) host.removeEventListener('storage', fromWindow);
      };
    },
    snapshot() {
      try {
        const store = host.localStorage;
        const drafts = [];
        for (let i = 0; i < store.length; i++) {
          const key = store.key(i);
          if (!key?.startsWith(prefix)) continue;
          const text = store.getItem(key);
          if (text && text.length <= max) drafts.push([key.slice(prefix.length), text]);
        }
        // The stable primitive stays equal when relevant data has not changed.
        return JSON.stringify(drafts.sort(([a], [b]) => a.localeCompare(b)));
      } catch {
        return null;
      }
    },
    write(text) {
      try {
        if (text) host.localStorage.setItem(prefix + owner, text);
        else host.localStorage.removeItem(prefix + owner);
      } catch {
        return false;
      }
      changed(); // Browsers do not send a storage event back to the writer.
      return true;
    },
  };
}

function DraftBoard() {
  const [owner] = useState(() => window.crypto.randomUUID());
  const [board] = useState(() => createBoard(window, owner));
  const [text, setText] = useState('');
  const [status, setStatus] = useState('Nothing queued.');
  const timer = useRef(null);
  const editor = useRef(null);
  const snapshot = useSyncExternalStore(board.subscribe, board.snapshot);
  const saved = snapshot === null ? [] : JSON.parse(snapshot);
  const drafts = saved.filter(([id]) => id !== owner);

  const cancel = () => {
    window.clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);

  function edit(value) {
    cancel();
    setText(value);
    setStatus('Local save queued.');
    timer.current = window.setTimeout(() => {
      timer.current = null;
      setStatus(board.write(value) ? 'Local change saved.' : 'Local save failed. Copy your text before leaving.');
    }, delay);
  }

  function discard() {
    cancel();
    setText('');
    setStatus(board.write('') ? 'Your draft discarded.' : 'Pending save cancelled; saved copy could not be removed.');
    editor.current.focus();
  }

  return <main>
    <h1>Keep cross-tab drafts separate</h1>
    <p>Sample ticket: refund follow-up. This editor writes to its own draft only. Other copies are for review.</p>
    <label htmlFor="cross-tab-note">This tab’s draft</label>
    <textarea id="cross-tab-note" ref={editor} value={text} maxLength={max} rows={4}
      onChange={(event) => edit(event.currentTarget.value)} />
    <button type="button" onClick={discard}>Discard this tab’s draft</button>
    <p role="status">{status}</p>
    {snapshot === null && <p>Browser storage is unavailable.</p>}
    <h2>Drafts saved by other page sessions</h2>
    {drafts.length === 0 ? <p>No other drafts.</p> : <ul>
      {drafts.map(([id, draft], index) => <li key={id}>
        <blockquote>{draft}</blockquote>
        <button type="button" disabled={text.length > 0} onClick={() => {
          edit(draft);
          editor.current.focus();
        }}>Copy draft {index + 1} to this empty editor</button>
      </li>)}
    </ul>}
  </main>;
}

createRoot(document.getElementById('root')).render(<DraftBoard />);
