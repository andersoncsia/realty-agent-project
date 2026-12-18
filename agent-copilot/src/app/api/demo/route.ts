import { cookies } from 'next/headers';
import { handle } from '@/lib/api.ts';
import { isIsoDate } from '@/lib/dates.ts';
import { ActionError } from '@/lib/documents.ts';
import { seed } from '@/lib/seed.ts';
import { getSession } from '@/lib/session.ts';

export const POST = (req: Request) => handle(req, async () => {
  const body = await req.json() as { reset?: boolean; today?: string; member?: string };
  const { db, members } = await getSession();
  if (body.reset) await seed(db);
  if (body.today !== undefined) {
    if (!isIsoDate(body.today)) throw new ActionError('invalid_date', 422);
    await db.query('update demo_state set today = $1', [body.today]);
  }
  if (body.member !== undefined) {
    if (!members.some((m) => m.key === body.member)) throw new ActionError('not_found', 404);
    (await cookies()).set('member', body.member, { httpOnly: true, sameSite: 'lax', path: '/' });
  }
});
