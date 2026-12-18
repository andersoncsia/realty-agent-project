'use client';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { call } from './client-api.ts';

export function UploadButton({ dealId, label, small, ghost }: { dealId: string; label: string; small?: boolean; ghost?: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const upload = async (file: File) => {
    setBusy(true); setError('');
    try {
      const form = new FormData();
      form.append('file', file);
      const { id } = await call<{ id: string }>(`deals/${dealId}/documents`, 'POST', form);
      router.push(`/documents/${id}`);
    } catch (e) { setError((e as Error).message); setBusy(false); }
  };
  return (
    <span className="actions">
      <input ref={input} type="file" accept="application/pdf" hidden aria-label={label}
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) upload(f); }} />
      <button className={`btn${small ? ' sm' : ''}${ghost ? ' ghost' : ''}`} disabled={busy} onClick={() => input.current?.click()}>
        {busy ? 'Uploading…' : label}
      </button>
      {error && <span role="alert" className="small" style={{ color: 'var(--red)' }}>{error}</span>}
    </span>
  );
}
