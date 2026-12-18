import { handle, requireId } from '@/lib/api.ts';
import { ActionError } from '@/lib/documents.ts';
import { getDocument } from '@/lib/queries.ts';
import { getSession } from '@/lib/session.ts';

export const GET = (req: Request, ctx: { params: Promise<{ id: string }> }) => handle(req, async () => {
  const found = await getDocument((await getSession()).db, requireId((await ctx.params).id));
  if (!found) throw new ActionError('not_found', 404);
  return found;
});
