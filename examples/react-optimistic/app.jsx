import React, { useEffect, useReducer, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { boardReducer, initialRows, visibleCompleted } from './model.mjs';

function fakeWrite(next, shouldFail, signal, id) {
  return new Promise((resolve, reject) => {
    const after = () => {
      signal.removeEventListener('abort', cancelled);
      if (shouldFail) reject(new Error('synthetic rejected write'));
      else resolve(next);
    };
    const timer = setTimeout(after, id === 'A' ? 650 : 250);
    const cancelled = () => { clearTimeout(timer); reject(new DOMException('cancelled', 'AbortError')); };
    if (signal.aborted) cancelled();
    else signal.addEventListener('abort', cancelled, { once: true });
  });
}

function Board() {
  const [rows, dispatch] = useReducer(boardReducer, initialRows);
  const [rejectNextA, setRejectNextA] = useState(true);
  const inFlight = useRef(new Map());
  const sequence = useRef(0);
  useEffect(() => {
    const operations = inFlight.current;
    return () => {
      for (const controller of operations.values()) controller.abort();
      operations.clear();
    };
  }, []);

  async function toggle(row) {
    const operations = inFlight.current;
    if (operations.has(row.id)) return;
    const operationId = ++sequence.current;
    const controller = new AbortController();
    operations.set(row.id, controller);
    const next = !visibleCompleted(row);
    const shouldFail = row.id === 'A' && rejectNextA;
    if (shouldFail) setRejectNextA(false);
    dispatch({ type: 'begin', id: row.id, operationId, next });
    try {
      const completed = await fakeWrite(next, shouldFail, controller.signal, row.id);
      if (!controller.signal.aborted) dispatch({ type: 'success', id: row.id, operationId, completed });
    } catch {
      if (!controller.signal.aborted) dispatch({ type: 'failure', id: row.id, operationId });
    } finally {
      if (operations.get(row.id) === controller) operations.delete(row.id);
    }
  }

  return <ul aria-label="Synthetic support board">
    {rows.map(row => <li key={row.id} data-ticket={row.id}>
      <strong>{row.label}</strong>
      <p role="status">{visibleCompleted(row) ? 'Complete' : 'Open'}{row.pending ? ', saving…' : ''}{row.error ? '. ' + row.error : ''}</p>
      <button type="button" aria-label={'Toggle ' + row.label} aria-pressed={visibleCompleted(row)}
        aria-disabled={Boolean(row.pending)} onClick={() => toggle(row)}>
        {row.pending ? 'Saving…' : 'Toggle status'}
      </button>
    </li>)}
  </ul>;
}

function App() {
  const [route, setRoute] = useState('board');
  const heading = useRef(null);
  useEffect(() => { heading.current.focus(); }, [route]);
  return <main>
    <nav aria-label="Exercise views">
      <button type="button" onClick={() => setRoute('board')} aria-current={route === 'board' ? 'page' : undefined}>Board</button>
      <button type="button" onClick={() => setRoute('notes')} aria-current={route === 'notes' ? 'page' : undefined}>Notes</button>
    </nav>
    <h1 ref={heading} tabIndex={-1}>{route === 'board' ? 'Optimistic support board' : 'Release notes'}</h1>
    {route === 'board'
      ? <><p>Toggle refund, then toggle address before refund settles. The first refund write is deliberately rejected; retry it once and it should succeed. Navigating to Notes cancels work and resets the fixture on return.</p><Board /></>
      : <p>A real app must reconcile ambiguous writes against the server. This local exercise models a known rejection, not a lost success response.</p>}
  </main>;
}

createRoot(document.getElementById('root')).render(<App />);
