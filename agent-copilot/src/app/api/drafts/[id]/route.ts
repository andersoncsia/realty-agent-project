import { handle, requireId } from '@/lib/api.ts';
import { editDraft } from '@/lib/emails.ts';
import { getSession } from '@/lib/session.ts';

export const PATCH = (req: Request, ctx: { params: Promise<{ id: string }> }) => handle(req, async () => {
  const { body, version } = await req.json() as { body: string; version: number };
  const { db, member } = await getSession();
  return { version: await editDraft(db, requireId((await ctx.params).id), String(body), version, member.id) };
});
