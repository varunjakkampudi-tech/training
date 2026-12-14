'use client';

import { useEffect, useState } from 'react';

const fallback = 'Detailed';

function preference() {
  try {
    return window.localStorage.getItem('training:invoice-display') === 'Compact' ? 'Compact' : fallback;
  } catch {
    return fallback;
  }
}

export default function Preference({ unstable }) {
  const [mode, setMode] = useState(() =>
    unstable && typeof window !== 'undefined' ? preference() : fallback
  );
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setMode(preference());
    setReady(true);
  }, []);

  return (
    <div>
      <p>Display: {mode}</p>
      <button disabled={!ready} onClick={() => setMode(current => current === 'Compact' ? fallback : 'Compact')}>
        Toggle display
      </button>
    </div>
  );
}
