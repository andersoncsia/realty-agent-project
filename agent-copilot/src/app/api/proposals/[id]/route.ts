import { handle, requireId } from '@/lib/api.ts';
import { ActionError, decideProposal, type Decision } from '@/lib/documents.ts';
import { decideProgress } from '@/lib/emails.ts';
import { getSession } from '@/lib/session.ts';

export const PATCH = (req: Request, ctx: { params: Promise<{ id: string }> }) => handle(req, async () => {
  const body = await req.json() as Decision;
  if (!['confirm', 'reject', 'reopen'].includes(body.decision)) throw new ActionError('invalid_decision', 422);
  const id = requireId((await ctx.params).id);
  const { db, member, today } = await getSession();
  const fromEmail = (await db.query('select 1 from proposals where id = $1 and email_id is not null', [id])).rows.length > 0;
  if (!fromEmail) return decideProposal(db, id, body, member.id);
  if (body.decision === 'reopen') throw new ActionError('already_decided');
  await decideProgress(db, id, { decision: body.decision, date: body.date }, member, today);
});
