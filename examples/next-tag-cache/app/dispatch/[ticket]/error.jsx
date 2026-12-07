'use client';

export default function DispatchError() {
  return <section aria-labelledby="dispatch-error">
    <h2 id="dispatch-error">Dispatch status unavailable</h2>
    <p role="alert">The status could not be checked. No dispatch was changed.</p>
    <button type="button" onClick={() => window.location.reload()}>Retry status request</button>
  </section>;
}
