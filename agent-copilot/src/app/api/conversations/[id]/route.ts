import { handle, requireId } from '@/lib/api.ts';
import { ActionError } from '@/lib/documents.ts';
import { runDraft, runTriage } from '@/lib/email-job.ts';
import { linkToDeal, openDraft, setNeedsReply } from '@/lib/emails.ts';
import { getSession } from '@/lib/session.ts';

/** Body: {deal_id, remember} links it to a deal and sorts it again. {needs_reply} corrects the sorting. */
export const PATCH = (req: Request, ctx: { params: Promise<{ id: string }> }) => handle(req, async () => {
  const id = requireId((await ctx.params).id);
  const body = await req.json() as { deal_id?: string; remember?: boolean; needs_reply?: boolean };
  const { db, member } = await getSession();
  if (body.deal_id !== undefined) {
    await linkToDeal(db, id, requireId(String(body.deal_id)), body.remember === true, member.id);
    void runTriage(db, id);
  } else if (typeof body.needs_reply === 'boolean') {
    await setNeedsReply(db, id, body.needs_reply, member.id);
    const draft = body.needs_reply && await openDraft(db, id, member.id, false);
    if (draft) void runDraft(db, draft);
  } else throw new ActionError('nothing_to_change', 422);
});
