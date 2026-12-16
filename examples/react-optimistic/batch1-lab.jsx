import React, { Profiler, Suspense, lazy, startTransition, useActionState, useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useFormStatus } from 'react-dom';
import './batch1-lab.css';

const items = Array.from({ length: 1200 }, (_, index) => ({ id: index + 1, name: `Sample ${String(index + 1).padStart(4, '0')}` }));
const promises = new Map();
const Panel = lazy(() => new Promise((resolve, reject) => setTimeout(() => {
  if (new URLSearchParams(location.search).has('fail')) reject(new Error('Synthetic deferred panel failure'));
  else resolve(import('./batch1-panel.jsx'));
}, 500)));
const recommendationsFail = new URLSearchParams(location.search).has('reject');
const roomListeners = new Map();
const roomCounts = new Map();
const countListeners = new Set();
function notifyCounts() { for (const listener of countListeners) listener(); }
const omitRoomCleanup = new Set();
function subscribe(room, listener) {
  const listeners = roomListeners.get(room) ?? new Set();
  listeners.add(listener); roomListeners.set(room, listeners);
  roomCounts.set(room, (roomCounts.get(room) ?? 0) + 1); notifyCounts();
  return () => { if (listeners.delete(listener)) { roomCounts.set(room, Math.max(0, (roomCounts.get(room) ?? 1) - 1)); notifyCounts(); } };
}
function publish(room, sample) { for (const listener of roomListeners.get(room) ?? []) listener(sample); }

function readResource(key, delay, profileName) {
  if (!promises.has(key)) {
    let status = 'pending';
    let result;
    const promise = new Promise((resolve, reject) => setTimeout(() => {
      const fail = recommendationsFail && key === 'recommendations';
      status = fail ? 'rejected' : 'fulfilled';
      result = fail ? new Error('Synthetic recommendation request failed') : key.startsWith('profile:') ? `${profileName}'s profile ready` : `${key[0].toUpperCase()}${key.slice(1)} ready`;
      (fail ? reject : resolve)(result);
    }, delay));
    // Attach a handler immediately so the demo does not report an unhandled rejection.
    promise.catch(() => {});
    promises.set(key, { read() { if (status === 'pending') throw promise; if (status === 'rejected') throw result; return result; } });
  }
  return promises.get(key).read();
}

class LabErrorBoundary extends React.Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  render() {
    if (this.state.error) return <p role="alert">Panel failed: {this.state.error.message} <button type="button" onClick={() => location.assign(location.pathname)}>Retry with healthy data</button></p>;
    return this.props.children;
  }
}

class ActionErrorBoundary extends React.Component {
  state = { error: null };
  retryButton = React.createRef();
  static getDerivedStateFromError(error) { return { error }; }
  componentDidUpdate(previousProps, previousState) {
    if (!previousState.error && this.state.error) this.retryButton.current?.focus();
  }
  retry = () => this.setState({ error: null }, () => document.getElementById('action-email')?.focus());
  render() {
    if (this.state.error) return <section aria-labelledby="action-error-title">
      <h2 id="action-error-title">Invitation action could not finish</h2>
      <p role="alert">{this.state.error.message}</p>
      <button ref={this.retryButton} type="button" onClick={this.retry}>Return to invitation form</button>
    </section>;
    return this.props.children;
  }
}

function StateSnapshotLab() {
  const [count, setCount] = useState(0);
  const [trace, setTrace] = useState([]);
  function record(message) { setTrace(rows => [...rows, message].slice(-6)); }
  function queueDirectUpdates() {
    const snapshot = count;
    setCount(count + 1);
    setCount(count + 1);
    setCount(count + 1);
    record(`This event read snapshot ${snapshot}; three direct updates were queued.`);
  }
  function queueFunctionalUpdates() {
    const snapshot = count;
    setCount(value => value + 1);
    setCount(value => value + 1);
    setCount(value => value + 1);
    record(`This event read snapshot ${snapshot}; three updater functions were queued.`);
  }
  return <section aria-labelledby="snapshot-title"><h2 id="snapshot-title">State snapshots and queued updates</h2>
    <p>Each click handler reads the count from the render that created it. Three direct updates use that same snapshot; updater functions instead compose in the queue.</p>
    <p role="status" aria-label="Counter value">Count: {count}</p>
    <div className="controls"><button type="button" onClick={queueDirectUpdates}>Queue three direct updates</button><button type="button" onClick={queueFunctionalUpdates}>Queue three functional updates</button><button type="button" onClick={() => { setCount(0); setTrace([]); }}>Reset counter</button></div>
    <ol aria-label="State snapshot trace">{trace.map((entry, index) => <li key={`${entry}-${index}`}>{entry}</li>)}</ol>
  </section>;
}

const identityItems = [{id: 'a', label: 'A'}, {id: 'b', label: 'B'}];

function IdentityCounter({group, item}) {
  const [count, setCount] = useState(0);
  return <li className="identity-item"><output aria-label={`${group} ${item.label} count`}>{item.label}: {count}</output><button type="button" aria-label={`Increment ${group} ${item.label}`} onClick={() => setCount(value => value + 1)}>Increment {item.label}</button></li>;
}

function StateIdentityLab() {
  const [reversed, setReversed] = useState(false);
  const itemsInOrder = reversed ? [...identityItems].reverse() : identityItems;
  return <section aria-labelledby="identity-title"><h2 id="identity-title">State identity and list keys</h2>
    <p>Give item A a count, then reverse the list. With index keys, React preserves state at each position, so the count appears beside the other label. With stable item keys, the count follows item A.</p>
    <button type="button" aria-pressed={reversed} onClick={() => setReversed(value => !value)}>Reverse item order</button>
    <div className="identity-grid">
      <section aria-label="Position-based identity"><h3>Index keys: state stays at its position</h3><ul className="identity-list">{itemsInOrder.map((item, index) => <IdentityCounter key={index} group="Position" item={item} />)}</ul></section>
      <section aria-label="Stable item identity"><h3>Stable keys: state follows its item</h3><ul className="identity-list">{itemsInOrder.map(item => <IdentityCounter key={item.id} group="Stable" item={item} />)}</ul></section>
    </div>
  </section>;
}
function profileResource(profile) {
  const key = `profile:${profile}`;
  if (!promises.has(key)) {
    let status = 'pending'; let result;
    const promise = new Promise(resolve => setTimeout(() => { status = 'fulfilled'; result = `${profile}'s profile ready`; resolve(result); }, 650));
    promises.set(key, { read() { if (status === 'pending') throw promise; return result; } });
  }
  return promises.get(key).read();
}

function Profile({ profile }) { return <p>{profileResource(profile)}</p>; }
function Recommendations() { return <p>{readResource('recommendations', 1200)}</p>; }

function EffectsLab() {
  const [room, setRoom] = useState('alpha');
  const [samples, setSamples] = useState([]);
  const [broken, setBroken] = useState(false);
  const [, refreshCount] = useState(0);
  useEffect(() => {
    const refresh = () => refreshCount(value => value + 1);
    countListeners.add(refresh);
    return () => countListeners.delete(refresh);
  }, []);
  useEffect(() => {
    const unsubscribe = subscribe(room, sample => setSamples(rows => [...rows, `${room}: ${sample}`].slice(-6)));
    return () => { if (!omitRoomCleanup.has(room)) unsubscribe(); };
  }, [room]);
  function toggleBroken(event) {
    const next = event.target.checked;
    if (next) omitRoomCleanup.add(room);
    else omitRoomCleanup.delete(room);
    setBroken(next);
  }
  return <section aria-labelledby="effects-title"><h2 id="effects-title">Effect setup and cleanup</h2>
    <p>Change rooms and watch the active-listener count. Toggle the cleanup defect to create duplicate deliveries. Turning it off prevents later leaks but cannot reclaim a listener already leaked. The app uses Strict Mode so development replays the initial effect setup and cleanup.</p>
    <div className="controls"><button type="button" onClick={() => setRoom('alpha')}>Room alpha</button><button type="button" onClick={() => setRoom('beta')}>Room beta</button></div>
    <label className="check"><input type="checkbox" checked={broken} onChange={toggleBroken} /> Deliberately omit cleanup</label>
    <p role="status" aria-label="Active room listener count">Active listeners in {room}: {roomCounts.get(room) ?? 0}</p>
    <button type="button" onClick={() => publish(room, `sample ${Date.now()}`)}>Publish sample</button>
    <ul aria-label="Received room samples">{samples.map((sample,index) => <li key={`${sample}-${index}`}>{sample}</li>)}</ul>
  </section>;
}

const effectChoiceItems = ['Map the profile route', 'Validate the invite', 'Profile the list render'];

function EffectChoiceLab() {
  const [query, setQuery] = useState('');
  const [effectResults, setEffectResults] = useState(effectChoiceItems);
  const visibleResults = effectChoiceItems.filter(item => item.toLowerCase().includes(query.toLowerCase()));
  useEffect(() => {
    setEffectResults(effectChoiceItems.filter(item => item.toLowerCase().includes(query.toLowerCase())));
  }, [query]);

  return <section aria-labelledby="effect-choice-title">
    <h2 id="effect-choice-title">Debug the choice: Effect or render calculation?</h2>
    <p>Both panels filter the same fixed list. The left panel intentionally stores a value it can calculate from the query; the Effect synchronizes that duplicate state after a commit. The right panel calculates the visible list while rendering, so it has one source of truth. Do not copy the left pattern into application code.</p>
    <label htmlFor="effect-choice-query">Filter tasks</label>
    <input id="effect-choice-query" type="search" value={query} onChange={event => setQuery(event.target.value)} />
    <div className="identity-grid">
      <section aria-label="Effect-derived results">
        <h3>Stored results plus Effect</h3>
        <p role="status" aria-label="Effect result count">{effectResults.length} matching tasks</p>
        <ul aria-label="Effect-derived task results">{effectResults.map(item => <li key={item}>{item}</li>)}</ul>
      </section>
      <section aria-label="Render-derived results">
        <h3>Calculate during render</h3>
        <p role="status" aria-label="Render result count">{visibleResults.length} matching tasks</p>
        <ul aria-label="Render-derived task results">{visibleResults.map(item => <li key={item}>{item}</li>)}</ul>
      </section>
    </div>
    <p className="hint">The left panel can briefly commit stale results and then commit the Effect update. Use React DevTools Profiler to compare the interaction, then remove the duplicate state and Effect. If filtering becomes measurably expensive, consider memoization after measuring.</p>
  </section>;
}

function EffectRaceLab() {
  const [requestId, setRequestId] = useState('A');
  const [cleanupStrategy, setCleanupStrategy] = useState('ignore');
  const [result, setResult] = useState('');
  const [events, setEvents] = useState([]);
  useEffect(() => {
    let ignore = false;
    const controller = new AbortController();
    const delay = requestId === 'A' ? 1100 : 250;
    setResult('');
    setEvents(rows => [...rows, `Request ${requestId} started`].slice(-8));
    const timer = setTimeout(() => {
      controller.signal.removeEventListener('abort', cancel);
      if (ignore) {
        setEvents(rows => [...rows, `Request ${requestId} finished late; ignored`].slice(-8));
        return;
      }
      setResult(`Record ${requestId} loaded`);
      setEvents(rows => [...rows, `Request ${requestId} applied`].slice(-8));
    }, delay);
    function cancel() {
      clearTimeout(timer);
      setEvents(rows => [...rows, `Request ${requestId} aborted by cleanup`].slice(-8));
    }
    if (cleanupStrategy === 'abort') controller.signal.addEventListener('abort', cancel, {once: true});
    return () => {
      ignore = true;
      if (cleanupStrategy === 'abort') controller.abort();
    };
  }, [requestId, cleanupStrategy]);
  return <section aria-labelledby="race-title"><h2 id="race-title">Debug a stale Effect response</h2>
    <p>Request A is deliberately slower than request B. Compare two cleanup contracts: Ignore obsolete response lets A finish but prevents its result from changing the UI; Abort pending request cancels this synthetic timer through an <code>AbortSignal</code>. For real fetch work, abort can stop client-side processing, but it cannot prove that a server never received or committed the request.</p>
    <label htmlFor="effect-cleanup-strategy">Effect cleanup strategy</label><select id="effect-cleanup-strategy" value={cleanupStrategy} onChange={event => setCleanupStrategy(event.target.value)}><option value="ignore">Ignore obsolete response</option><option value="abort">Abort pending request</option></select>
    <div className="controls"><button type="button" aria-pressed={requestId === 'A'} onClick={() => setRequestId('A')}>Load record A</button><button type="button" aria-pressed={requestId === 'B'} onClick={() => setRequestId('B')}>Load record B</button></div>
    <p role="status" aria-label="Latest record result">{result || `Loading record ${requestId}…`}</p>
    <ol aria-label="Effect request trace">{events.map((event, index) => <li key={`${event}-${index}`}>{event}</li>)}</ol>
  </section>;
}

function SuspenseExamples() {
  const [profile, setProfile] = useState('Ada');
  return <section aria-labelledby="suspense-title">
    <h2 id="suspense-title">Suspense reveal boundaries</h2>
    <div className="controls"><button type="button" onClick={() => startTransition(() => setProfile('Ada'))}>Load Ada</button><button type="button" onClick={() => startTransition(() => setProfile('Grace'))}>Load Grace</button></div>
    <Suspense fallback={<p role="status">Loading profile and recommendations…</p>}>
      <Profile profile={profile} />
      <LabErrorBoundary><Suspense fallback={<p role="status">Loading recommendations…</p>}>
        <Recommendations />
      </Suspense></LabErrorBoundary>
      </Suspense>
    <p className="hint">Add <code>?reject=1</code> to the URL to send recommendations to the Error Boundary. Add <code>?fail=1</code> to test the lazy-import fallback error.</p>
  </section>;
}

function AccessibleForm() {
  const emailId = useId();
  const errorId = useId();
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  function submit(event) {
    event.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setError('Enter a valid email address.'); setSaved(false); return; }
    setError(''); setSaved(true);
  }
  return <section aria-labelledby="form-title"><h2 id="form-title">Accessible invite form</h2>
    <form onSubmit={submit} noValidate>
      <label htmlFor={emailId}>Email address</label>
      <input id={emailId} name="email" type="email" autoComplete="email" required value={email}
        aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined}
            onChange={event => { setEmail(event.target.value); setError(''); setSaved(false); }} />
      {error && <p id={errorId} className="error" role="alert">{error}</p>}
      <label className="check"><input type="checkbox" name="updates" value="yes" /> Send me product updates</label>
      <button type="submit">Validate invite</button>
      <p role="status" aria-live="polite">{saved ? `Invite is ready for ${email}.` : ''}</p>
    </form>
  </section>;
}

const initialInviteActionState = { error: '', message: '', email: '', reference: '', actions: 0 };

function InviteActionSubmit() {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending}>{pending ? 'Sending invite…' : 'Send invite'}</button>;
}

function React19ActionForm() {
  const errorId = useId();
  const emailRef = useRef(null);
  const submitLocked = useRef(false);
  const actionCount = useRef(0);
  const [email, setEmail] = useState('');
  const [mode, setMode] = useState('success');
  const [state, formAction, isPending] = useActionState(async (_previousState, formData) => {
    const actionNumber = ++actionCount.current;
    await new Promise(resolve => setTimeout(resolve, 600));
    const email = String(formData.get('email') ?? '').trim();
    const reference = String(formData.get('reference') ?? '').trim();
    const requestedMode = String(formData.get('mode') ?? 'success');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { error: 'Enter a valid email address.', message: '', email, reference, actions: actionNumber };
    }
    if (requestedMode === 'known-error') {
      return { error: 'This address is already on the invitation list.', message: '', email, reference, actions: actionNumber };
    }
    if (requestedMode === 'reject') throw new Error('Synthetic invitation service failure');
    return { error: '', message: `Invite is ready for ${email}.`, email, actions: actionNumber };
  }, initialInviteActionState);

  useEffect(() => {
    if (state.error) emailRef.current?.focus();
  }, [state.actions, state.error]);
  useEffect(() => {
    if (!isPending) submitLocked.current = false;
  }, [isPending]);
  const fieldError = state.error && state.email === email ? state.error : '';

  function guardDuplicateSubmit(event) {
    if (submitLocked.current) {
      event.preventDefault();
      return;
    }
    submitLocked.current = true;
  }

  return <section aria-labelledby="action-form-title"><h2 id="action-form-title">React 19 form Actions</h2>
    <p>A function-valued <code>&lt;form action&gt;</code> receives <code>FormData</code>. <code>useActionState</code> holds the result and pending flag; a child submit button reads its parent form with <code>useFormStatus</code>.</p>
    <form aria-label="React 19 invitation Action" action={formAction} onSubmit={guardDuplicateSubmit} noValidate aria-busy={isPending}>
      <label htmlFor="action-email">Invitation email (controlled)</label>
      <input ref={emailRef} id="action-email" name="email" type="email" autoComplete="email"
        value={email} onChange={event => setEmail(event.target.value)} aria-invalid={Boolean(fieldError)}
        aria-describedby={fieldError ? errorId : undefined} />
      <label htmlFor="action-reference">Reference code (uncontrolled)</label>
      <input id="action-reference" name="reference" defaultValue="" />
      {fieldError && <p id={errorId} className="error" role="alert">{fieldError}</p>}
      <label htmlFor="action-mode">Synthetic result</label>
      <select id="action-mode" name="mode" value={mode} onChange={event => setMode(event.target.value)}>
        <option value="success">Success</option>
        <option value="known-error">Known validation error</option>
        <option value="reject">Rejected async work</option>
      </select>
      <InviteActionSubmit />
      <p role="status" aria-live="polite">{state.message}</p>
      <p role="status" aria-label="Action invocation count">Action runs: {state.actions}</p>
      <p role="status" aria-label="Submitted reference code">Action reference: {state.reference}</p>
    </form>
  </section>;
}

function React19ActionLab() {
  return <ActionErrorBoundary><React19ActionForm /></ActionErrorBoundary>;
}

const SlowResults = React.memo(function SlowResults({ query }) {
  const deferred = useDeferredValue(query);
  const filtered = useMemo(() => items.filter(item => item.name.toLowerCase().includes(deferred.toLowerCase())), [deferred]);
  return <div aria-busy={query !== deferred}>
    <p role="status">{filtered.length} matching rows{query !== deferred ? ' · updating results' : ''}</p>
    <ul className="results" aria-label="Filtered sample rows">{filtered.slice(0, 40).map(item => <li key={item.id}>{item.name}</li>)}</ul>
  </div>;
});

function ProfilerLab() {
  const [query, setQuery] = useState('');
  const [commits, setCommits] = useState([]);
  const pendingCommits = React.useRef([]);
  function onRender(id, phase, actualDuration, baseDuration, startTime, commitTime) {
    pendingCommits.current.unshift({ id, phase, actualDuration: actualDuration.toFixed(2), baseDuration: baseDuration.toFixed(2), commitTime: commitTime.toFixed(1) });
    pendingCommits.current = pendingCommits.current.slice(0, 8);
  }
  return <section aria-labelledby="profile-title"><h2 id="profile-title">Profiler and deferred search</h2>
    <p>The result subtree is wrapped in <code>React.memo</code>. The browser Profiler records commits for the wrapped tree, which can include a parent commit even when a memoized descendant skips rendering. Use the separate RTL memoization check to verify that render decision; use this browser panel to inspect timing fields only. Timings are local development samples.</p>
    <label htmlFor="filter-query">Filter 1,200 rows</label><input id="filter-query" type="search" value={query} onChange={event => setQuery(event.target.value)} />
    <Profiler id="SearchResults" onRender={onRender}><SlowResults query={query} /></Profiler>
    <button type="button" onClick={() => setCommits([...pendingCommits.current])}>Show recorded commits</button>
    <h3>Recent Profiler commits</h3><ol className="commits" aria-label="Recent Profiler commits">{commits.map((entry, index) => <li key={`${entry.commitTime}-${index}`}>{entry.phase}: actual {entry.actualDuration} ms; base {entry.baseDuration} ms (local development sample)</li>)}</ol>
  </section>;
}

function App() {
  return <main>
    <header><p className="eyebrow">React 19 · local synthetic data</p><h1>State, Suspense, Forms &amp; Profiling Lab</h1><p>Runnable companion to the React course. No API, account, or remote data is used.</p></header>
    <nav aria-label="Lab sections"><a href="#snapshot-title">State</a><a href="#identity-title">State identity</a><a href="#effects-title">Effects</a><a href="#effect-choice-title">Effect or render?</a><a href="#suspense-title">Suspense</a><a href="#form-title">Forms</a><a href="#action-form-title">React 19 Actions</a><a href="#profile-title">Profiler</a><a href="./">Optimistic board</a></nav>
    <LabErrorBoundary><Suspense fallback={<p role="status">Loading code-split panel…</p>}><Panel /></Suspense></LabErrorBoundary>
    <StateSnapshotLab />
    <StateIdentityLab />
    <EffectsLab />
    <EffectChoiceLab />
    <EffectRaceLab />
    <SuspenseExamples />
    <AccessibleForm />
    <React19ActionLab />
    <ProfilerLab />
    <footer>React Profiler adds overhead. Timings describe this browser session only; use a consistent production profiling setup for comparisons.</footer>
  </main>;
}

createRoot(document.getElementById('root')).render(<React.StrictMode><App /></React.StrictMode>);
