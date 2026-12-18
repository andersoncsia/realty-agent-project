import { readFile } from 'node:fs/promises';
import { requireId } from '@/lib/api.ts';
import { filePath } from '@/lib/db.ts';

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const pdf = await readFile(filePath(requireId((await ctx.params).id)));
    return new Response(new Uint8Array(pdf), { headers: { 'content-type': 'application/pdf', 'content-disposition': 'inline' } });
  } catch {
    return new Response('Not found', { status: 404 });
  }
}
