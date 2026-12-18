import { cookies } from 'next/headers';
import { getDb } from './db.ts';

export type Member = { id: string; key: string; name: string; role: 'lead' | 'agent' | 'assistant' };

/** Demo only: whoever the switcher says. Replaced by Google sign-in before any real data. */
export async function getSession() {
  const db = await getDb();
  const key = (await cookies()).get('member')?.value ?? 'maria';
  const { rows: members } = await db.query<Member>('select id, key, name, role from members order by name');
  const { rows } = await db.query<{ today: string }>('select today from demo_state');
  const member = members.find((m) => m.key === key) ?? members.find((m) => m.key === 'maria')!;
  return { db, member, members, today: rows[0].today };
}
