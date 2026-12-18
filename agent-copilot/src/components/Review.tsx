'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { formatDate } from '../lib/dates.ts';
import type { Proposal } from '../lib/documents.ts';
import type { DocumentRow } from '../lib/queries.ts';
import { call } from './client-api.ts';
import { messageFor } from './messages.ts';

type Data = { document: DocumentRow; proposals: Proposal[] };
type Value = Proposal['value'];

const money = (cents: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
function show(p: Proposal, v: Value | null): string {
  if (!v) return '';
  if (p.target === 'party') return [v.name, v.organization].filter(Boolean).join(' · ');
  if (p.target_key === 'purchase_price') return money(v.cents!);
  const date = p.target === 'milestone' ? v.due_date : v.date;
  return date ? formatDate(date) : 'No date yet';
}

export function Review({ initial }: { initial: Data }) {
  const router = useRouter();
  const [data, setData] = useState(initial);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { document: doc, proposals } = data;

  const load = async () => setData(await call<Data>(`documents/${doc.id}`, 'GET'));
  useEffect(() => {
    if (doc.status !== 'extracting') return;
    const timer = setInterval(() => { load().catch(() => {}); }, 2000);
    return () => clearInterval(timer);
  }, [doc.status, doc.id]);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true); setError('');
    try { await action(); await load(); } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  const decide = (p: Proposal, body: object) => run(() => call(`proposals/${p.id}`, 'PATCH', body));

  const settled = proposals.filter((p) => p.status !== 'pending').length;
  const ready = doc.status === 'needs_review' && settled === proposals.length;
  const activate = () => run(async () => {
    await call(`documents/${doc.id}/activate`, 'POST');
    router.push(`/deals/${doc.deal_id}`);
    router.refresh();
  });

  return (
    <>
      <div className="head">
        <div>
          <h1>Review {doc.filename}</h1>
          <p className="muted small" style={{ marginTop: 6 }}>Check each item against the document. Nothing becomes a deadline until you confirm it.</p>
        </div>
        {doc.status === 'activated' && <span className="chip green">On the timeline</span>}
        {doc.status === 'needs_review' && (
          <div className="actions">
            <span className="small strong">{settled} of {proposals.length} checked</span>
            <div className="progress"><span style={{ width: `${proposals.length ? (settled / proposals.length) * 100 : 100}%` }} /></div>
            <button className="btn" disabled={!ready || busy} onClick={activate}>Add to timeline</button>
          </div>
        )}
      </div>
      {error && <p role="alert" className="notice red">{error}</p>}
      {doc.unreadable_pages.length > 0 && (
        <p className="notice">Page {doc.unreadable_pages.join(', ')} couldn’t be read. Check those pages yourself and add any deadline by hand.</p>
      )}

      <div className="review">
        <section className="pdf" aria-label="Document">
          <iframe key={page} title={doc.filename} src={`/api/documents/${doc.id}/file#page=${page}&view=FitH`} />
          <a className="small" href={`/api/documents/${doc.id}/file`} target="_blank" rel="noreferrer">Open the PDF in a new tab</a>
        </section>

        <section className="stack" style={{ gap: 12 }} aria-label="Items found" aria-busy={doc.status === 'extracting'}>
          {doc.status === 'extracting' && !doc.stalled && (
            <div className="card empty" role="status">
              <div className="spinner" aria-hidden="true" />
              <div className="strong">Reading the document</div>
              <p className="muted small">This usually takes under a minute. You can leave this page and come back.</p>
            </div>
          )}
          {(doc.status === 'failed' || doc.stalled) && (
            <div className="card empty">
              <div className="strong">The document wasn’t read</div>
              <p className="small">{doc.stalled ? 'Reading stopped before it finished.' : messageFor(doc.error_code)} No deadlines were created.</p>
              <button className="btn sm" disabled={busy} onClick={() => run(() => call(`documents/${doc.id}/retry`, 'POST'))}>Try again</button>
            </div>
          )}
          {doc.status === 'needs_review' && !proposals.length && (
            <div className="card empty">
              <div className="strong">Nothing new in this document</div>
              <p className="small muted">We found no dates or terms that differ from the deal.</p>
            </div>
          )}
          {proposals.map((p) => (
            <Item key={`${p.id}-${p.status}-${show(p, p.value)}`} p={p} locked={doc.status !== 'needs_review' || busy} decide={decide} showPage={setPage} />
          ))}
        </section>
      </div>
    </>
  );
}

function Item({ p, locked, decide, showPage }: {
  p: Proposal; locked: boolean; decide: (p: Proposal, body: object) => void; showPage: (page: number) => void;
}) {
  const proposedDate = p.target === 'milestone' ? p.value.due_date : p.value.date;
  const isDate = p.target === 'milestone' || p.target_key === 'acceptance_date';
  const missing = isDate && !proposedDate;
  const [editing, setEditing] = useState(false);
  const form = (editing || missing) && p.status === 'pending';
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const raw = String(new FormData(e.currentTarget).get('value'));
    decide(p, { decision: 'confirm', ...(isDate ? { date: raw } : { cents: Math.round(Number(raw) * 100) }) });
  };
  return (
    <article className={`item ${p.status}${p.previous_value && p.status === 'pending' ? ' changed' : ''}`}>
      <div>
        <div className="actions" style={{ gap: 8 }}>
          <h2 style={{ fontSize: 14 }}>{p.label}</h2>
          {p.previous_value && <span className="chip amber">Changed</span>}
          {p.quote && !p.quote_verified && <span className="chip amber">Quote not verified</span>}
        </div>
        <div className="value num">{show(p, p.decided_value ?? p.value)}</div>
        {p.previous_value && <div className="small muted">Was {show(p, p.previous_value)}</div>}
        {p.calculation && <div className="small muted">{p.calculation}</div>}
        {p.quote && (
          <blockquote>“{p.quote}” {p.page && <button className="link" onClick={() => showPage(p.page!)}>Page {p.page}</button>}</blockquote>
        )}
        {p.quote && !p.quote_verified && <div className="small" style={{ color: 'var(--amber)' }}>These words weren’t found in the document’s text. Check the page before confirming.</div>}
        {form && (
          <form onSubmit={submit}>
            {isDate
              ? <input className="field" type="date" name="value" aria-label={`${p.label} date`} defaultValue={proposedDate ?? ''} required />
              : <input className="field" type="number" name="value" min="1" step="0.01" aria-label={`${p.label} in dollars`} defaultValue={p.value.cents! / 100} required />}
            <button className="btn sm" disabled={locked}>Save and confirm</button>
            {editing && <button type="button" className="link" onClick={() => setEditing(false)}>Cancel</button>}
          </form>
        )}
      </div>
      <div className="side-actions">
        {p.status === 'pending' ? (
          <>
            {!form && <button className="btn sm" disabled={locked} onClick={() => decide(p, { decision: 'confirm' })}>Confirm</button>}
            {!form && p.target !== 'party' && <button className="link" disabled={locked} onClick={() => setEditing(true)}>Edit</button>}
            {p.target_key !== 'acceptance_date' && <button className="link" disabled={locked} onClick={() => decide(p, { decision: 'reject' })}>Leave out</button>}
          </>
        ) : (
          <>
            <span className={`chip ${p.status === 'confirmed' ? 'green' : ''}`} style={{ textAlign: 'center' }}>{p.status === 'confirmed' ? 'Confirmed' : 'Left out'}</span>
            {!locked && <button className="link" onClick={() => decide(p, { decision: 'reopen' })}>Undo</button>}
          </>
        )}
      </div>
    </article>
  );
}
