export default function DispatchLayout({ children }) {
  return <main>
    <h1>Dispatch status</h1>
    <p>Check the latest handoff for a synthetic dispatch ticket.</p>
    {children}
  </main>;
}
