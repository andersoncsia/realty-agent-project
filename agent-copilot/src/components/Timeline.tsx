'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { diffDays, formatDate } from '../lib/dates.ts';
import { dueText } from '../lib/due-text.ts';
import type { Milestone } from '../lib/documents.ts';
import { call } from './client-api.ts';

export function Timeline({ dealId, milestones, today }: { dealId: string; milestones: Milestone[]; today: string }) {
  const router = useRouter();
  const [editing, setEditing] = useState<string | null>(null);   // milestone id, or "new"
  const [error, setError] = useState('');
  const send = async (path: string, method: string, body: object) => {
    setError('');
    try { await call(path, method, body); setEditing(null); router.refresh(); } catch (e) { setError((e as Error).message); }
  };
  return (
    <>
      {error && <p role="alert" className="notice red" style={{ margin: 12 }}>{error}</p>}
      <ol className="timeline" style={{ padding: '8px 0' }}>
        {milestones.map((m) => {
          const days = m.due_date ? diffDays(today, m.due_date) : null;
          const soon = m.status === 'pending' && days !== null && days <= 3;
          return (
            <li key={m.id} className={m.status === 'done' ? 'done' : soon ? 'soon' : ''}>
              <div className="grow">
                <div className="strong">{m.label}</div>
                <div className="small muted">
                  {m.status === 'done' ? `Done ${formatDate(m.completed_on!, false)} · ${m.source}` : m.status === 'waived' ? 'Waived' : m.source}
                </div>
              </div>
              <div className={`when num${soon ? ' soon' : ''}`}>
                {m.due_date ? formatDate(m.due_date, false) : 'No date'}
                {soon && <div className="small">{dueText(days!)}</div>}
              </div>
              <div className="tools">
                {editing === m.id ? (
                  <form className="actions" onSubmit={(e) => {
                    e.preventDefault();
                    send(`milestones/${m.id}`, 'PATCH', { due_date: new FormData(e.currentTarget).get('date') });
                  }}>
                    <input className="field" type="date" name="date" aria-label={`New date for ${m.label}`} defaultValue={m.due_date ?? ''} required />
                    <button className="btn sm">Save date</button>
                    <button type="button" className="link" onClick={() => setEditing(null)}>Cancel</button>
                  </form>
                ) : m.status === 'pending' ? (
                  <>
                    <button className="link" onClick={() => send(`milestones/${m.id}`, 'PATCH', { status: 'done' })}>Mark done</button>
                    <button className="link" onClick={() => setEditing(m.id)}>Change date</button>
                  </>
                ) : <button className="link" onClick={() => send(`milestones/${m.id}`, 'PATCH', { status: 'pending' })}>Reopen</button>}
              </div>
            </li>
          );
        })}
      </ol>
      <div className="row" style={{ borderTop: '1px solid var(--line-soft)' }}>
        {editing === 'new' ? (
          <form className="actions" onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            send(`deals/${dealId}/milestones`, 'POST', { label: f.get('label'), due_date: f.get('date') });
          }}>
            <input className="field" name="label" aria-label="Deadline name" placeholder="Deadline name" required />
            <input className="field" type="date" name="date" aria-label="Deadline date" required />
            <button className="btn sm">Add deadline</button>
            <button type="button" className="link" onClick={() => setEditing(null)}>Cancel</button>
          </form>
        ) : <button className="btn sm ghost" onClick={() => setEditing('new')}>Add deadline</button>}
      </div>
    </>
  );
}
