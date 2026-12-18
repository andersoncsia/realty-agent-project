import { handle, requireId } from '@/lib/api.ts';
import { activateDocument } from '@/lib/documents.ts';
import { getSession } from '@/lib/session.ts';

export const POST = (req: Request, ctx: { params: Promise<{ id: string }> }) => handle(req, async () => {
  const { db, member } = await getSession();
  return { deal_id: await activateDocument(db, requireId((await ctx.params).id), member.id) };
});
