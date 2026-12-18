'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { formatDate } from '../lib/dates.ts';
import type { Progress } from '../lib/queries.ts';
import { call } from './client-api.ts';

/** News the AI found in emails. Nothing here is on the timeline until someone confirms it. */
export function ProgressStrip({ items }: { items: Progress[] }) {
  return items.length ? (
    <section className="progress-strip" aria-label="News to confirm">
      {items.map((p) => <Item key={p.id} p={p} />)}
    </section>
  ) : null;
}

function Item({ p }: { p: Progress }) {
  const router = useRouter();
  const [date, setDate] = useState(p.value.date ?? '');
  const [editing, setEditing] = useState(!p.value.date);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const decide = async (decision: 'confirm' | 'reject') => {
    setBusy(true); setError('');
    try { await call(`proposals/${p.id}`, 'PATCH', { decision, date: date || undefined }); router.refresh(); }
    catch (e) { setError((e as Error).message); setBusy(false); }
  };
  const done = p.value.event === 'completed';
  return (
    <div className="news">
      <div className="grow">
        <div className="small strong" style={{ color: 'var(--amber)' }}>{done ? 'Add to the timeline as done?' : 'Add this appointment to the timeline?'}</div>
        <div className="strong">{p.milestone_label ?? p.label}{!editing && date && <> · {formatDate(date, false)}</>}</div>
        <blockquote className="small">“{p.quote}” <span className="muted">{p.from_name}</span></blockquote>
        {!p.quote_verified && <p className="small" style={{ color: 'var(--red)' }}>These words aren’t in the email. Check it before you confirm.</p>}
        {editing && (
          <label className="small actions" style={{ marginTop: 6 }}>{done ? 'Done on' : 'Date'}
            <input className="field" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        )}
        {error && <p role="alert" className="small" style={{ color: 'var(--red)' }}>{error}</p>}
      </div>
      <div className="actions">
        <button className="btn sm" disabled={busy || !date} onClick={() => decide('confirm')}>Confirm</button>
        {!editing && <button className="btn sm ghost" disabled={busy} onClick={() => setEditing(true)}>Change date</button>}
        <button className="link" disabled={busy} onClick={() => decide('reject')}>Dismiss</button>
      </div>
    </div>
  );
}
