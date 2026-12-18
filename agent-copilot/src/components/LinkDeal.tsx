'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { call } from './client-api.ts';

type Props = { id: string; sender: string; current: string | null; suggested: string | null; deals: { id: string; title: string }[] };

export function LinkDeal({ id, sender, current, suggested, deals }: Props) {
  const router = useRouter();
  const [deal, setDeal] = useState(suggested ?? '');
  const [remember, setRemember] = useState(!current);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const link = async () => {
    setBusy(true); setError('');
    try { await call(`conversations/${id}`, 'PATCH', { deal_id: deal, remember }); router.refresh(); }
    catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  return (
    <div className="link-deal">
      <label className="small strong" htmlFor="deal">{current ? 'Move to' : 'Which deal is this about?'}</label>
      <select id="deal" className="field" value={deal} onChange={(e) => setDeal(e.target.value)}>
        <option value="">Choose a deal</option>
        {deals.filter((d) => d.id !== current).map((d) => <option key={d.id} value={d.id}>{d.title}{d.id === suggested ? ' (suggested)' : ''}</option>)}
      </select>
      <label className="small check"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
        Also link future emails from {sender} to this deal</label>
      <div className="actions">
        <button className="btn sm" disabled={!deal || busy} onClick={link}>{current ? 'Move' : 'Link to deal'}</button>
        {!current && <span className="small muted">Your whole team will see it once it’s linked.</span>}
      </div>
      {error && <p role="alert" className="small" style={{ color: 'var(--red)' }}>{error}</p>}
    </div>
  );
}
