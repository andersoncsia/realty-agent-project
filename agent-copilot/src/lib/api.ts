import { NextResponse } from 'next/server';
import { ActionError } from './documents.ts';

/** Every write goes through here: same-origin check, and one error shape for the UI. */
export async function handle(req: Request, fn: () => Promise<unknown>, status = 200): Promise<NextResponse> {
  const origin = req.headers.get('origin');
  if (origin && new URL(origin).host !== req.headers.get('host'))
    return NextResponse.json({ error: { code: 'bad_origin' } }, { status: 403 });
  try {
    return NextResponse.json((await fn()) ?? { ok: true }, { status });
  } catch (e) {
    if (e instanceof ActionError) return NextResponse.json({ error: { code: e.code } }, { status: e.status });
    console.error(e);
    return NextResponse.json({ error: { code: 'server_error' } }, { status: 500 });
  }
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export function requireId(id: string): string {
  if (!UUID.test(id)) throw new ActionError('not_found', 404);
  return id;
}
