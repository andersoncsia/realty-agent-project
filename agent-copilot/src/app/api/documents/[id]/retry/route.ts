import { handle, requireId } from '@/lib/api.ts';
import { ActionError } from '@/lib/documents.ts';
import { runExtraction } from '@/lib/extraction-job.ts';
import { getSession } from '@/lib/session.ts';

export const POST = (req: Request, ctx: { params: Promise<{ id: string }> }) => handle(req, async () => {
  const id = requireId((await ctx.params).id);
  const { db } = await getSession();
  const { rows } = await db.query(
    `update documents set status = 'extracting', error_code = null, extraction_started_at = now()
      where id = $1 and (status = 'failed' or (status = 'extracting' and extraction_started_at < now() - interval '3 minutes'))
      returning id`, [id]);
  if (!rows.length) throw new ActionError('not_retryable');
  void runExtraction(db, id);
}, 202);
