import { handle, requireId } from '@/lib/api.ts';
import { sendDraft } from '@/lib/emails.ts';
import { getSession } from '@/lib/session.ts';

/** Demo: records the reply as sent. No email leaves this computer. */
export const POST = (req: Request, ctx: { params: Promise<{ id: string }> }) => handle(req, async () => {
  const { body, version, accept_stale } = await req.json() as { body: string; version: number; accept_stale?: boolean };
  const { db, member } = await getSession();
  await sendDraft(db, requireId((await ctx.params).id), { body: String(body), version, accept_stale: accept_stale === true }, member.id);
});
