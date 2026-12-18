import { handle, requireId } from '@/lib/api.ts';
import { ActionError } from '@/lib/documents.ts';
import { runTriage } from '@/lib/email-job.ts';
import { getSession } from '@/lib/session.ts';

/** Tries again after a failure, or when the server stopped midway. */
export const POST = (req: Request, ctx: { params: Promise<{ id: string }> }) => handle(req, async () => {
  const id = requireId((await ctx.params).id);
  const { db, member } = await getSession();
  const { rows } = await db.query(
    `update conversations set triage_status = 'pending', error_code = null, triage_started_at = now()
      where id = $1 and (deal_id is not null or $2 = any(member_ids))
        and (triage_status = 'failed' or (triage_status = 'pending' and triage_started_at < now() - interval '3 minutes'))
      returning id`, [id, member.id]);
  if (!rows.length) throw new ActionError('already_running');
  void runTriage(db, id);
}, 202);
