import { updateTag } from 'next/cache';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';

function fixturePath(topic) {
  const base = new URL(process.env.TRAINING_INVENTORY_ORIGIN);
  if (base.protocol !== 'http:' || base.hostname !== '127.0.0.1' || !base.port
      || base.username || base.password) {
    throw new Error('Use only the disposable loopback origin created by the verifier');
  }
  base.pathname = '/' + topic;
  return base;
}

async function readFixture(topic) {
  const response = await fetch(fixturePath(topic), {
    cache: 'force-cache',
    next: { tags: ['training-' + topic] },
  });
  if (!response.ok) throw new Error('Fixture read failed');
  const { revision } = await response.json();
  if (!Number.isInteger(revision)) throw new Error('Invalid fixture revision');
  return revision;
}

async function refreshInventory() {
  'use server';
  // Fixed synthetic tag. This is not a public mutation or an auth example.
  updateTag('training-inventory');
  redirect('/');
}

export default async function Page() {
  // Render per request, while the two explicitly cached data reads can persist.
  await connection();
  const [inventory, catalog] = await Promise.all([
    readFixture('inventory'), readFixture('catalog'),
  ]);
  return (
    <main>
      <h1>Synthetic store inventory</h1>
      <p>Inventory revision: {inventory}</p>
      <p>Catalog revision: {catalog}</p>
      <form action={refreshInventory}><button>Refresh inventory</button></form>
    </main>
  );
}
