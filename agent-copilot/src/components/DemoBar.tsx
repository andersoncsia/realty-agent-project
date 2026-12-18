'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { call } from './client-api.ts';

type Props = { member: string; members: { key: string; name: string }[]; today: string };

export function DemoBar({ member, members, today }: Props) {
  const router = useRouter();
  const [error, setError] = useState('');
  const send = async (body: object) => {
    setError('');
    try { await call('demo', 'POST', body); router.refresh(); } catch (e) { setError((e as Error).message); }
  };
  return (
    <div className="demobar">
      <span className="note">Demo with fictional data. Don’t add real client documents or emails.{error && ` ${error}`}</span>
      <label>Viewing as
        <select value={member} onChange={(e) => send({ member: e.target.value })}>
          {members.map((m) => <option key={m.key} value={m.key}>{m.name}</option>)}
        </select>
      </label>
      <label>Today is
        <input type="date" key={today} defaultValue={today} onChange={(e) => e.target.value && send({ today: e.target.value })} />
      </label>
      <button onClick={() => {
        if (confirm('Reset the demo? Uploaded documents, confirmed deadlines, new emails and replies will be removed.'))
          send({ reset: true }).then(() => router.push('/'));
      }}>Reset demo</button>
    </div>
  );
}
