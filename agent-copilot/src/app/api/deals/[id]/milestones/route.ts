import { handle, requireId } from '@/lib/api.ts';
import { isIsoDate } from '@/lib/dates.ts';
import { ActionError } from '@/lib/documents.ts';
import { getSession } from '@/lib/session.ts';

export const POST = (req: Request, ctx: { params: Promise<{ id: string }> }) => handle(req, async () => {
  const dealId = requireId((await ctx.params).id);
  const { label, due_date } = await req.json() as { label?: string; due_date?: string };
  if (!label?.trim()) throw new ActionError('label_required', 422);
  if (!isIsoDate(due_date)) throw new ActionError('invalid_date', 422);
  const { db, member } = await getSession();
  await db.transaction(async (tx) => {
    const { rows } = await tx.query<{ id: string }>(
      `insert into milestones (deal_id, kind, label, due_date, source, confirmed_by)
       select id, 'custom', $2, $3, 'Added by hand', $4 from deals where id = $1 returning id`,
      [dealId, label.trim(), due_date, member.id]);
    if (!rows.length) throw new ActionError('not_found', 404);
    await tx.query(
      `insert into audit_log (actor_member_id, action, entity_type, entity_id, detail) values ($1,'milestone.create','milestone',$2,$3)`,
      [member.id, rows[0].id, { due_date }]);
  });
}, 201);
