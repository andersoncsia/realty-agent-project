import { handle, requireId } from '@/lib/api.ts';
import { ActionError, decideProposal, type Decision } from '@/lib/documents.ts';
import { getSession } from '@/lib/session.ts';

export const PATCH = (req: Request, ctx: { params: Promise<{ id: string }> }) => handle(req, async () => {
  const body = await req.json() as Decision;
  if (!['confirm', 'reject', 'reopen'].includes(body.decision)) throw new ActionError('invalid_decision', 422);
  const { db, member } = await getSession();
  await decideProposal(db, requireId((await ctx.params).id), body, member.id);
});
