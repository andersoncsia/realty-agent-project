'use client';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { call } from './client-api.ts';

type Props = { member: string; memberName: string; scripts: { key: string; title: string; from: string }[]; people: { name: string; email: string }[] };

export function SimulateEmail({ member, memberName, scripts, people }: Props) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const arrive = async (body: object) => {
    setBusy(true); setError('');
    try {
      const { id, to } = await call<{ id: string; to: string }>('demo/emails', 'POST', body);
      if (to !== member) await call('demo', 'POST', { member: to });
      dialog.current?.close();
      router.push(`/inbox?c=${id}`);
      router.refresh();
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  return (
    <>
      <button className="btn sm ghost" onClick={() => { setError(''); dialog.current?.showModal(); }}>Simulate a new email</button>
      <dialog ref={dialog} aria-labelledby="sim">
        <div className="head"><h2 id="sim">Simulate a new email</h2><button className="link" onClick={() => dialog.current?.close()}>Close</button></div>
        <p className="small muted">Ready-made emails arrive in Maria’s inbox.</p>
        <div className="scripts">
          {scripts.map((s) => (
            <button key={s.key} className="script" disabled={busy} onClick={() => arrive({ script: s.key })}>
              <span className="strong">{s.title}</span><span className="small muted">{s.from}</span>
            </button>
          ))}
        </div>
        <form onSubmit={(e) => {
          e.preventDefault();
          arrive(Object.fromEntries(new FormData(e.currentTarget)));
        }}>
          <h3 className="strong">Or write your own, to {memberName}</h3>
          <label className="small">From<input className="field" name="from_name" required placeholder="Name" list="people" onChange={(e) => {
            const known = people.find((p) => p.name === e.target.value);
            const address = e.target.form!.elements.namedItem('from_email') as HTMLInputElement;
            if (known) address.value = known.email;
          }} /></label>
          <datalist id="people">{people.map((p) => <option key={p.email} value={p.name} />)}</datalist>
          <label className="small">Email address<input className="field" name="from_email" type="email" required placeholder="name@example.com" /></label>
          <label className="small">Subject<input className="field" name="subject" required /></label>
          <label className="small">Message<textarea className="field" name="body" rows={4} required /></label>
          <button className="btn sm" disabled={busy}>Receive this email</button>
        </form>
        {error && <p role="alert" className="notice red">{error}</p>}
      </dialog>
    </>
  );
}
