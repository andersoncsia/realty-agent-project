'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { call } from './client-api.ts';

/** Asks for a draft when a conversation that needs a reply is opened and has none yet. */
export function StartDraft({ id }: { id: string }) {
  const router = useRouter();
  const [error, setError] = useState('');
  useEffect(() => {
    call(`conversations/${id}/draft`, 'POST', {}).then(() => router.refresh(), (e: Error) => setError(e.message));
  }, [id, router]);
  return error ? <p role="alert" className="notice red">{error}</p> : <Writing />;
}

export const Writing = () => <div className="draft busy" role="status"><div className="spinner" /><span className="muted">Writing a draft…</span></div>;

/** One button that calls the API and reloads the page's data. */
export function ActionButton({ path, method, body, label, className = 'btn sm ghost' }: {
  path: string; method: string; body?: object; label: string; className?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <>
      <button className={className} disabled={busy} onClick={async () => {
        setBusy(true); setError('');
        try { await call(path, method, body); router.refresh(); } catch (e) { setError((e as Error).message); }
        setBusy(false);
      }}>{label}</button>
      {error && <span role="alert" className="small" style={{ color: 'var(--red)' }}>{error}</span>}
    </>
  );
}
