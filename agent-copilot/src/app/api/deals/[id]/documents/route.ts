import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { handle, requireId } from '@/lib/api.ts';
import { filePath } from '@/lib/db.ts';
import { ActionError } from '@/lib/documents.ts';
import { runExtraction } from '@/lib/extraction-job.ts';
import { getSession } from '@/lib/session.ts';

const MAX_BYTES = 20 * 1024 * 1024;

export const POST = (req: Request, ctx: { params: Promise<{ id: string }> }) => handle(req, async () => {
  const dealId = requireId((await ctx.params).id);
  const { db, member } = await getSession();
  const file = (await req.formData()).get('file');
  if (!(file instanceof File)) throw new ActionError('file_required', 422);
  if (file.size > MAX_BYTES) throw new ActionError('file_too_large', 413);
  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.subarray(0, 5).toString('latin1') !== '%PDF-') throw new ActionError('not_a_pdf', 422);
  if (!(await db.query('select 1 from deals where id = $1', [dealId])).rows.length) throw new ActionError('not_found', 404);

  const sha = createHash('sha256').update(bytes).digest('hex');
  const { rows } = await db.query<{ id: string }>(
    `insert into documents (deal_id, filename, sha256, uploaded_by) values ($1,$2,$3,$4)
     on conflict (deal_id, sha256) do nothing returning id`, [dealId, file.name, sha, member.id]);
  if (!rows.length) {   // same file again: open the one we already have
    const same = await db.query<{ id: string }>('select id from documents where deal_id = $1 and sha256 = $2', [dealId, sha]);
    return { id: same.rows[0].id, existing: true };
  }
  await writeFile(filePath(rows[0].id), bytes);
  void runExtraction(db, rows[0].id);
  return { id: rows[0].id };
}, 202);
