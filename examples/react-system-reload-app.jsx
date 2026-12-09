import React, {useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';

const endpoint = '/api/receipted-note';
const key = 'training:pending-receipt:v1';
const hold = 'hold';
const ttl = 5 * 60 * 1000;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

function load() {
  const raw = sessionStorage.getItem(key);
  if (raw === null) return null;
  if (raw === hold) return hold;
  let record;
  try {record = JSON.parse(raw);} catch {return hold;}
  const now = Date.now();
  return typeof record?.id === 'string' && uuid.test(record.id) &&
    Number.isSafeInteger(record.expires) && record.expires > now && record.expires <= now + ttl
    ? {id:record.id,expires:record.expires}
    : hold;
}

function App() {
  const [state,setState] = useState({kind:'boot',status:'Opening editor.'});
  const [draft,setDraft] = useState('');
  const active = useRef(false);
  useEffect(() => {
    const cancel = new AbortController();
    async function boot() {
      try {
        const pending = load();
        if (pending === hold) {
          sessionStorage.setItem(key,hold); // Discard expired or malformed lookup material.
          setState({kind:'hold',status:'Recovery window ended. Check server history before editing again.'});
          return;
        }
        if (pending) {
          setState({kind:'pending',pending,status:'Unconfirmed save found. Check the receipt; no write was sent.'});
          return;
        }
        const response = await fetch(endpoint,{cache:'no-store',signal:cancel.signal});
        if (!response.ok) throw new Error('Cannot read current revision');
        const current = await response.json();
        if (!cancel.signal.aborted) setState({kind:'ready',current,status:'Ready to edit.'});
      } catch {
        if (!cancel.signal.aborted) setState({kind:'hold',status:'Recovery storage or the current revision is unavailable. No write was sent.'});
      }
    }
    void boot();
    return () => cancel.abort();
  },[]);
  useEffect(() => {
    if (state.kind !== 'pending' && state.kind !== 'confirmed') return;
    const timer = setTimeout(() => {
      if (active.current) return; // An in-flight lookup handles its own deadline.
      try {
        if (sessionStorage.getItem(key) === null) return; // Already acknowledged.
        sessionStorage.setItem(key,hold);
      } catch { /* remain locked even if storage is blocked */ }
      setState(old => (old.kind === 'pending' || old.kind === 'confirmed') && old.pending.id === state.pending.id
        ? {kind:'hold',status:'Recovery window ended. Check server history before editing again.'}
        : old);
    },Math.max(0,state.pending.expires - Date.now()));
    return () => clearTimeout(timer);
  },[state]);

  async function settle(response,pending) {
    if (!response.ok) throw new Error('Receipt unavailable');
    const result = await response.json();
    if (Date.now() >= pending.expires) throw new Error('Recovery window ended');
    if (result.receipt?.id !== pending.id ||
      !Number.isSafeInteger(result.current?.revision) || typeof result.current?.text !== 'string') {
      throw new Error('Receipt does not match operation');
    }
    // Let the user see confirmation before garbage-collecting its lookup key.
    setDraft('');
    setState({kind:'confirmed',pending,current:result.current,status:'Save confirmed. Showing the current server note.'});
  }

  function acknowledge() {
    if (state.kind !== 'confirmed') return;
    try {sessionStorage.removeItem(key);}
    catch {
      setState({...state,status:'Save confirmed, but recovery storage could not be cleared. Editing remains locked.'});
      return;
    }
    setState({kind:'ready',current:state.current,status:'Ready to edit.'});
  }

  async function save(event) {
    event.preventDefault();
    if (active.current || state.kind !== 'ready' || !draft.trim()) return;
    const pending = {id:crypto.randomUUID(),expires:Date.now() + ttl};
    active.current = true;
    try {
      sessionStorage.setItem(key,JSON.stringify(pending)); // Store ID and expiry before any request.
    } catch {
      active.current = false;
      setState({kind:'hold',status:'Cannot persist the receipt safely. No write was sent.'});
      return;
    }
    setState({kind:'saving',status:'Saving note.'});
    try {
      const response = await fetch(endpoint,{
        method:'POST',headers:{'Content-Type':'application/json','X-Training-Drop-Reply':'1'},
        body:JSON.stringify({id:pending.id,baseRevision:state.current.revision,text:draft}),
        signal:AbortSignal.timeout(4000),
      });
      await settle(response,pending);
    } catch {
      setState({kind:'pending',pending,status:'Save response missing. Check the receipt before another write.'});
    } finally {active.current = false;}
  }

  async function recover() {
    if (active.current || state.kind !== 'pending') return;
    const pending = state.pending;
    const remaining = pending.expires - Date.now();
    if (remaining <= 0) {
      try {sessionStorage.setItem(key,hold);} catch { /* remain locked */ }
      setState({kind:'hold',status:'Recovery window ended. Check server history before editing again.'});
      return;
    }
    active.current = true;
    setState({kind:'checking',status:'Checking the receipt.'});
    try {
      const response = await fetch(endpoint + '/receipt', {
        headers:{'X-Training-Receipt-ID':pending.id},cache:'no-store',
        signal:AbortSignal.timeout(Math.min(4000,remaining)),
      });
      await settle(response,pending);
    } catch {
      setState({kind:'pending',pending,status:'Receipt unavailable. The save remains unconfirmed; no write was sent.'});
    } finally {active.current = false;}
  }

  return <main>
    <h1>Recover a pending note after reload</h1>
    <p role="status">{state.status}</p>
    {state.current && <p>Current note: {state.current.text} (revision {state.current.revision})</p>}
    <form onSubmit={save}>
      <label htmlFor="draft">Synthetic note</label><br/>
      <textarea id="draft" value={draft} maxLength={2000} disabled={state.kind !== 'ready'}
        onChange={event => setDraft(event.target.value)}/><br/>
      <button disabled={state.kind !== 'ready' || !draft.trim()}>Save training note</button>
    </form>
    <p><button type="button" onClick={recover} disabled={state.kind !== 'pending'}>Check saved receipt</button></p>
    {state.kind === 'confirmed' && <p><button type="button" onClick={acknowledge}>Continue editing</button></p>}
  </main>;
}
createRoot(document.querySelector('#app')).render(<App/>);
