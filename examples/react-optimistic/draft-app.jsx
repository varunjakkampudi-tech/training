import React, { useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { makeDraftStore } from './draft-store.mjs';

const drafts = makeDraftStore(() => window.localStorage);
const updated = new URLSearchParams(window.location.search).get('revision') === '2';
const tickets = [
  { id: 'refund', label: 'Refund', revision: updated ? 2 : 1,
    canonical: updated ? 'Receipt verified on the server.' : 'Waiting for receipt.' },
  { id: 'address', label: 'Address', revision: 1, canonical: 'Confirm delivery address.' },
];

function TicketEditor({ ticket, volatile }) {
  const [initial] = useState(() => drafts.read(ticket));
  const [review, setReview] = useState(() => !volatile.current.has(ticket.id) &&
    (initial.state === 'stale' || initial.state === 'damaged') ? initial : null);
  const editor = useRef(null);
  const refocus = useRef(false);
  useLayoutEffect(() => {
    if (!review && refocus.current) {
      refocus.current = false;
      editor.current?.focus();
    }
  }, [review]);
  const [text, setText] = useState(() => volatile.current.get(ticket.id) ??
    (initial.state === 'restored' ? initial.text : ticket.canonical));
  const [status, setStatus] = useState(() => volatile.current.has(ticket.id)
    ? 'This edit is only in this tab and will be lost on reload.'
    : initial.state === 'restored' ? 'Draft restored from this browser.'
    : initial.state === 'unavailable' ? 'Browser storage is unavailable.' : '');

  function update(next) {
    setText(next);
    const stored = drafts.write(ticket, next);
    if (stored) volatile.current.delete(ticket.id);
    else volatile.current.set(ticket.id, next);
    setStatus(stored ? 'Draft saved in this browser, not on the server.'
      : 'This edit is only in this tab and will be lost on reload.');
  }

  function discard() {
    if (!drafts.remove(ticket.id)) {
      setStatus('Could not remove the saved draft from this browser.');
      return;
    }
    volatile.current.delete(ticket.id);
    setText(ticket.canonical);
    refocus.current = review !== null;
    setReview(null);
    setStatus('Draft removed. Showing the current server text.');
  }

  function useOlder() {
    refocus.current = true;
    update(review.text);
    setReview(null);
  }

  return <section aria-labelledby="active-ticket">
    <h2 id="active-ticket">{ticket.label} note</h2>
    <p>Current server revision: {ticket.revision}.</p>
    {review?.state === 'stale' && <aside aria-label="Draft from a different revision">
      <p>Draft from revision {review.revision}. Review it before using it.</p>
      <blockquote>{review.text}</blockquote>
      <button type="button" onClick={useOlder}>Use saved draft</button>
    </aside>}
    {review?.state === 'damaged' && <p>The saved draft could not be read. Discard it to continue.</p>}
    <label htmlFor="ticket-note">Note draft</label>
    <textarea ref={editor} id="ticket-note" rows={6} maxLength={2000} readOnly={review !== null}
      value={text} onChange={event => update(event.target.value)} />
    <button type="button" onClick={discard}>Discard local draft</button>
    <p role="status">{status}</p>
  </section>;
}

function App() {
  const [selected, setSelected] = useState(tickets[0]);
  const volatile = useRef(new Map());
  return <main>
    <h1>Recovering per-ticket drafts</h1>
    <p>Synthetic local fixture. This saves a draft in this browser only; it never sends the editor contents.</p>
    <p><a href="/drafts?revision=2">Open updated refund revision</a> · <a href="/">Original optimistic board</a></p>
    <nav aria-label="Tickets">
      {tickets.map(ticket => <button key={ticket.id} type="button" aria-pressed={selected.id === ticket.id}
        onClick={() => setSelected(ticket)}>{ticket.label}</button>)}
    </nav>
    <TicketEditor key={selected.id} ticket={selected} volatile={volatile} />
  </main>;
}

createRoot(document.getElementById('root')).render(<App />);
