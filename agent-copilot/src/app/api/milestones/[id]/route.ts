import { handle, requireId } from '@/lib/api.ts';
import { isIsoDate } from '@/lib/dates.ts';
import { ActionError, type Milestone } from '@/lib/documents.ts';
import { getSession } from '@/lib/session.ts';

/** Body: {status: "done" | "pending" | "waived"} or {due_date}. */
export const PATCH = (req: Request, ctx: { params: Promise<{ id: string }> }) => handle(req, async () => {
  const id = requireId((await ctx.params).id);
  const { status, due_date } = await req.json() as { status?: string; due_date?: string };
  if (due_date !== undefined && !isIsoDate(due_date)) throw new ActionError('invalid_date', 422);
  if (status !== undefined && !['done', 'pending', 'waived'].includes(status)) throw new ActionError('invalid_status', 422);
  const { db, member, today } = await getSession();
  await db.transaction(async (tx) => {
    const { rows } = await tx.query<Milestone>('select * from milestones where id = $1 for update', [id]);
    if (!rows.length) throw new ActionError('not_found', 404);
    if (due_date !== undefined)   // a hand-typed date no longer follows the contract's formula
      await tx.query(
        `update milestones set due_date = $2, rule = null, source = 'Changed by hand', confirmed_by = $3, updated_at = now() where id = $1`,
        [id, due_date, member.id]);
    if (status !== undefined)
      await tx.query(
        `update milestones set status = $2, completed_on = $3, confirmed_by = $4, updated_at = now() where id = $1`,
        [id, status, status === 'done' ? today : null, member.id]);
    await tx.query(
      `insert into audit_log (actor_member_id, action, entity_type, entity_id, detail) values ($1,'milestone.update','milestone',$2,$3)`,
      [member.id, id, { before: { status: rows[0].status, due_date: rows[0].due_date }, change: { status, due_date } }]);
  });
});
