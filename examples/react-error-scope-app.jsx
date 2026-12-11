import React, { Component, useState } from 'react';
import { createRoot } from 'react-dom/client';

class Boundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed
      ? <p role="alert">Summary could not be displayed.</p>
      : this.props.children;
  }
}

function Summary({ broken }) {
  if (broken) throw new Error('Synthetic summary render failure');
  return <p>Summary ready.</p>;
}

function Board() {
  const [broken, setBroken] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState('No refresh attempted.');
  async function refresh() {
    try {
      // A bounded in-memory stand-in, not an HTTP request.
      await Promise.reject(new Error('Synthetic connection failure'));
    } catch {
      setStatus('Refresh failed. Existing view kept.');
    }
  }
  return <main>
    <h1>Incident drill</h1>
    <button onClick={() => setBroken(true)}>Break summary render</button>{' '}
    <button onClick={() => { setBroken(false); setAttempt(value => value + 1); }}>Restore summary</button>{' '}
    <button onClick={refresh}>Refresh data</button>
    <p role="status">{status}</p>
    <Boundary key={attempt}><Summary broken={broken}/></Boundary>
  </main>;
}

createRoot(document.querySelector('#app'), {
  onCaughtError(error) { console.info('Caught render:', error.message); },
}).render(<Board/>);
