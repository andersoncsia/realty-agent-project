'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { openPlaceholders, placeholder } from '../lib/drafts.ts';
import type { DraftView } from '../lib/queries.ts';
import { call } from './client-api.ts';
import { messageFor } from './messages.ts';

export function DraftEditor({ draft, conversationId, reader }: { draft: DraftView; conversationId: string; reader: string }) {
  const router = useRouter();
  const [body, setBody] = useState(draft.body);
  const [keep, setKeep] = useState(false);
  const [writing, setWriting] = useState(!draft.no_draft_reason && draft.status === 'ready');
  const [busy, setBusy] = useState<'send' | 'again' | null>(null);
  const [error, setError] = useState('');
  const version = useRef(draft.version);
  const saved = useRef(draft.body);
  const saving = useRef<Promise<void>>(Promise.resolve());
  const area = useRef<HTMLTextAreaElement>(null);
  const gaps = openPlaceholders(body);

  // One save at a time, so each carries the version the last one returned.
  const save = (text: string) => saving.current = saving.current.then(async () => {
    if (text === saved.current) return;
    version.current = (await call<{ version: number }>(`drafts/${draft.id}`, 'PATCH', { body: text, version: version.current })).version;
    saved.current = text;
  }).catch((e: Error) => setError(e.message));

  useEffect(() => {
    if (body === saved.current || busy) return;
    const timer = setTimeout(() => save(body), 1000);
    return () => clearTimeout(timer);
  });
  useEffect(() => {   // grow with the text instead of scrolling inside the page
    const el = area.current;
    if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight + 2}px`; }
  }, [body, writing]);

  const send = async () => {
    setBusy('send'); setError('');
    await saving.current;
    try { await call(`drafts/${draft.id}/send`, 'POST', { body, version: version.current, accept_stale: keep }); router.refresh(); }
    catch (e) { setError((e as Error).message); setBusy(null); }
  };
  const again = async () => {
    if (body !== draft.body && !confirm('Write a new draft? Your changes to this one will be lost.')) return;
    setBusy('again'); setError('');
    await saving.current;
    try { await call(`conversations/${conversationId}/draft`, 'POST', { replace: true }); router.refresh(); }
    catch (e) { setError((e as Error).message); setBusy(null); }
  };

  if (!writing) return (
    <div className="draft">
      <div className="draft-body">
        <div className="strong">{draft.status === 'failed' ? 'The draft couldn’t be written' : 'No draft for this one'}</div>
        <p style={{ marginTop: 6 }}>{draft.status === 'failed' ? messageFor(draft.error_code) : draft.no_draft_reason}</p>
        <div className="actions" style={{ marginTop: 14 }}>
          <button className="btn sm" onClick={() => setWriting(true)}>Write my own reply</button>
          {draft.status === 'failed' && <button className="btn sm ghost" disabled={!!busy} onClick={again}>Try again</button>}
        </div>
        {error && <p role="alert" className="small" style={{ color: 'var(--red)', marginTop: 8 }}>{error}</p>}
      </div>
    </div>
  );
  return (
    <>
      {draft.stale && !keep && (
        <div className="notice actions" role="status">
          <span className="grow">The deal changed after this draft was written.</span>
          <button className="btn sm" disabled={!!busy} onClick={again}>Write it again</button>
          <button className="link" onClick={() => setKeep(true)}>Keep my text</button>
        </div>
      )}
      <div className="draft">
        <header><label htmlFor="reply" className="strong">{draft.body ? 'AI draft' : 'Your reply'} to {reader}</label>
          <button className="btn sm ghost" disabled={!!busy} onClick={again}>Write it again</button></header>
        <textarea id="reply" ref={area} value={body} disabled={!!busy} onChange={(e) => setBody(e.target.value)} onBlur={() => save(body)} rows={8} />
        {gaps.map((g) => <Gap key={g} label={g} disabled={!!busy} fill={(text) => setBody((b) => b.replaceAll(placeholder(g), text))} />)}
        <footer>
          <button className="btn" disabled={!!busy || !body.trim() || gaps.length > 0 || (draft.stale && !keep)} onClick={send}>{busy === 'send' ? 'Sending…' : 'Send'}</button>
          {gaps.length > 0 && <span className="small" style={{ color: 'var(--amber)' }}>Fill {gaps.length === 1 ? 'the gap' : `${gaps.length} gaps`} to send</span>}
          <span className="small muted">Demo: the reply is only marked as sent. No email goes out.</span>
        </footer>
      </div>
      {error && <p role="alert" className="notice red">{error}</p>}
    </>
  );
}

function Gap({ label, disabled, fill }: { label: string; disabled: boolean; fill: (text: string) => void }) {
  return (
    <form className="gap" onSubmit={(e) => {
      e.preventDefault();
      const text = String(new FormData(e.currentTarget).get('value')).trim();
      if (text) fill(text);
    }}>
      <label className="grow"><span className="small strong">{label}</span>
        <input className="field" name="value" disabled={disabled} autoComplete="off" placeholder="Type what to say here" /></label>
      <button className="btn sm ghost" disabled={disabled}>Fill in</button>
    </form>
  );
}
