import { handle } from '@/lib/api.ts';
import { SCRIPTS } from '@/lib/demo-emails.ts';
import { ActionError } from '@/lib/documents.ts';
import { runTriage } from '@/lib/email-job.ts';
import { receiveEmail } from '@/lib/emails.ts';
import { demoAddress } from '@/lib/seed.ts';
import { getSession } from '@/lib/session.ts';

/** Demo: pretends an email arrived. Body: {script} for a ready-made one to Maria, or your own text to whoever you are viewing as. */
export const POST = (req: Request) => handle(req, async () => {
  const body = await req.json() as { script?: string; from_name?: string; from_email?: string; subject?: string; body?: string };
  const { db, member, members } = await getSession();
  let email;
  if (body.script !== undefined) {
    if (!Object.hasOwn(SCRIPTS, body.script)) throw new ActionError('not_found', 404);
    const s = SCRIPTS[body.script as keyof typeof SCRIPTS];
    const from: { name: string; email: string } = typeof s.from === 'string' ? { name: s.from, email: demoAddress(s.from) } : s.from;
    email = { member_id: members.find((m) => m.key === 'maria')!.id, from_name: from.name, from_email: from.email, subject: s.subject, body: s.body };
  } else {
    const [name, address, subject, text] = [body.from_name, body.from_email, body.subject, body.body].map((s) => String(s ?? '').trim());
    if (!name || !subject || !text || !/^\S+@\S+\.\S+$/.test(address)) throw new ActionError('email_incomplete', 422);
    if (text.length > 20000) throw new ActionError('email_too_long', 422);
    email = { member_id: member.id, from_name: name, from_email: address, subject, body: text };
  }
  const { conversation_id } = await db.transaction((tx) => receiveEmail(tx, email));
  void runTriage(db, conversation_id);
  return { id: conversation_id, to: members.find((m) => m.id === email.member_id)!.key };
}, 202);
