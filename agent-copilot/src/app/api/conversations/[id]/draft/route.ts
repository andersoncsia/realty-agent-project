import { handle, requireId } from '@/lib/api.ts';
import { runDraft } from '@/lib/email-job.ts';
import { openDraft } from '@/lib/emails.ts';
import { getSession } from '@/lib/session.ts';

/** Writes a draft if there is none. {replace: true} writes a new one in place of the current one. */
export const POST = (req: Request, ctx: { params: Promise<{ id: string }> }) => handle(req, async () => {
  const id = requireId((await ctx.params).id);
  const { replace } = await req.json() as { replace?: boolean };
  const { db, member } = await getSession();
  const draft = await openDraft(db, id, member.id, replace === true);
  if (draft) void runDraft(db, draft);
}, 202);
