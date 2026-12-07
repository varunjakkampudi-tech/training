export const dynamic = 'force-dynamic';

export default async function DispatchPage({ params }) {
  const { ticket } = await params;
  if (!/^[a-z]{1,16}$/.test(ticket)) throw new Error('Invalid dispatch fixture ticket');
  const base = new URL(process.env.TRAINING_DISPATCH_ORIGIN);
  if (base.protocol !== 'http:' || base.hostname !== '127.0.0.1') {
    throw new Error('The dispatch exercise accepts a loopback origin only');
  }
  const url = new URL('/status/' + ticket, base);
  url.search = base.search;
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(20000) });
  if (!response.ok) {
    const diagnostic = await response.text();
    throw new Error('Dispatch origin failed (' + response.status + '): ' + diagnostic);
  }
  const { revision } = await response.json();
  if (!Number.isSafeInteger(revision) || revision < 1) throw new Error('Invalid origin revision');
  return <section aria-labelledby="dispatch-result">
    <h2 id="dispatch-result">Dispatch confirmed</h2>
    <p>Revision: {revision}</p>
  </section>;
}
