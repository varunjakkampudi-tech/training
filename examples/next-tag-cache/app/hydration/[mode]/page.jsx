import { notFound } from 'next/navigation';
import Preference from './preference';

export default async function Page({ params }) {
  const { mode } = await params;
  if (mode !== 'fixed' && mode !== 'control') notFound();
  return <main><h1>Invoice display preference</h1><Preference unstable={mode === 'control'} /></main>;
}
