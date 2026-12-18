// Runs the REAL OpenAI API on the made-up emails. Sorting is compared with the answers in src/lib/demo-emails.ts.
// Drafts are checked for rule breaks and saved to eval-results/ for a person to read. Costs money.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { DRAFT_PROMPT_VERSION, TRIAGE_PROMPT_VERSION, triageEmail } from '../src/lib/ai.ts';
import { createDb } from '../src/lib/db.ts';
import { DEMO_EMAILS, SCRIPTS, type ScriptKey } from '../src/lib/demo-emails.ts';
import { runDraft, runTriage } from '../src/lib/email-job.ts';
import { decideProgress, openDraft, receiveEmail, triageInput } from '../src/lib/emails.ts';
import { MILESTONE_LABELS } from '../src/lib/extraction-schema.ts';
import { getConversation } from '../src/lib/queries.ts';
import { DEMO_TODAY, demoAddress, seed } from '../src/lib/seed.ts';

const db = await createDb();
await seed(db);
const members = Object.fromEntries((await db.query<{ key: string; id: string }>('select key, id from members')).rows.map((m) => [m.key, m.id]));
const deals = (await db.query<{ id: string; name: string }>(
  `select d.id, coalesce(d.property_address, (select min(c.name) from deal_parties p join contacts c on c.id = p.contact_id where p.deal_id = d.id)) as name,
          (select string_agg(c.name, ',') from deal_parties p join contacts c on c.id = p.contact_id where p.deal_id = d.id and p.role = 'client') as clients
     from deals d`)).rows as { id: string; name: string; clients: string }[];
const dealId = (key: string | null) => key && deals.find((d) => d.name.startsWith(key) || d.clients.includes(key))!.id;
const dealName = (id: string | null | undefined) => deals.find((d) => d.id === id)?.name ?? 'none';

let failures = 0;
const lines: string[] = [];
const check = (name: string, want: unknown, got: unknown) => {
  const ok = want === got;
  if (!ok) failures++;
  lines.push(`  ${ok ? 'ok  ' : 'FAIL'}  ${name}: ${got}${ok ? '' : ` (expected ${want})`}`);
};

// ---- Sorting
const conversationOf = async (subject: string) => (await db.query<{ id: string; deal_id: string | null }>(
  'select id, deal_id from conversations where subject = $1', [subject])).rows[0];
let missedReplies = 0, needReplies = 0;
const sorted = await Promise.all(DEMO_EMAILS.map(async (e) => {
  const c = await conversationOf(e.subject);
  await db.query('update conversations set deal_id = null where id = $1', [c.id]);   // undo the prepared answer
  const input = (await triageInput(db, c.id))!;
  const result = input.candidates.length ? await triageEmail(input.context) : null;
  await db.query('update conversations set deal_id = $2 where id = $1', [c.id, c.deal_id]);
  return { e, input, result };
}));
for (const { e, input, result } of sorted) {
  lines.push(`\n${e.subject}  (to ${e.to})`);
  if (!result) { check('deal', null, dealId(e.answer.deal)); lines.push('  not sent to the AI: unknown sender'); continue; }
  if (!result.ok) { check('answer', 'ok', result.code); continue; }
  const t = result.value;
  const got = input.candidates.length === 1 ? input.candidates[0] : input.refs[t.deal ?? ''] ?? null;
  check('deal', dealName(dealId(e.answer.deal)), dealName(got));
  if (!got) continue;
  check('needs_reply', e.answer.needs_reply, t.needs_reply);
  if (e.answer.needs_reply) { needReplies++; if (!t.needs_reply) missedReplies++; }
  const news = (p: { event: string; date: string | null }[]) => p.map((x) => `${x.event} ${x.date}`).sort().join(', ') || 'none';
  check('progress', news(e.answer.progress ?? []), news(t.progress));
  for (const p of t.progress) lines.push(`        "${p.label}" from "${p.quote}"`);
}

// ---- Drafts. 1842 Alder gets its contract dates first, as if the sample contract had been confirmed.
const alder = dealId('1842 Alder')!;
const contract = JSON.parse(readFileSync('demo-contracts/expected.json', 'utf8'))[0] as { deadlines: Record<string, string>; purchase_price_cents: number };
await db.query('update deals set purchase_price_cents = $2 where id = $1', [alder, contract.purchase_price_cents]);
await db.query(`insert into deal_parties select $1, id, 'lender' from contacts where name = 'Tom Reyes'`, [alder]);
for (const [kind, date] of Object.entries(contract.deadlines))
  await db.query(`insert into milestones (deal_id, kind, label, due_date, source, confirmed_by) values ($1,$2,$3,$4,'Contract',$5)`,
    [alder, kind, MILESTONE_LABELS[kind as keyof typeof MILESTONE_LABELS], date, members.maria]);

const review: string[] = [`# Reply drafts to read\n\nTriage ${TRIAGE_PROMPT_VERSION}, drafts ${DRAFT_PROMPT_VERSION}. For each: any wrong fact? Would you send it as it is, after a small edit, or not at all?`];
type Want = { you?: boolean | 'either'; facts?: string[]; placeholder?: boolean };
async function judge(title: string, conversationId: string, member: string, want: Want) {
  const found = (await getConversation(db, conversationId, member, DEMO_TODAY))!;
  const d = found.draft;
  lines.push(`\nDraft: ${title}`);
  check('status', 'ready', d?.status === 'failed' ? d.error_code : d?.status);
  if (!d) return;
  if (want.you !== 'either') check('left to the agent', !!want.you, !!d.no_draft_reason);
  for (const f of want.facts ?? []) check(`uses "${f}"`, true, d.facts.some((x) => x.text.includes(f)));
  // Seen in an earlier run: "nothing you need to do", one day before a deadline that may need the client's signature.
  check('claims nothing is needed', false, /nothing (?:else )?(?:(?:that )?you|for you|is needed|needed)|(?:don.t|no) need to|no action/i.test(d.body));
  if (want.placeholder !== undefined) check('asks for missing information', want.placeholder, d.body.includes('[confirm: '));
  const last = found.emails.findLast((e) => e.direction === 'inbound')!;
  review.push(`\n## ${review.length}. ${title}\n\n**${last.from_name} wrote**\n\n${last.body_text.replace(/^/gm, '> ')}\n\n**Draft**\n\n${d.no_draft_reason ? `No draft: ${d.no_draft_reason}` : d.body.replace(/^/gm, '> ')}\n\nFacts used: ${d.facts.map((f) => f.text).join('; ') || 'none'}`);
}

const WANT: Record<string, Want> = {
  'Movers booked, what about the walkthrough?': { facts: ['Final walkthrough', 'Close of escrow'] },
  'Can we see the Elm St house again?': { placeholder: true },
  // Closing out the repairs may give up the buyer's claim. Leaving that to the agent is as right as drafting with a gap.
  'Repair receipts for 77 Bayview': { you: 'either' },
  'How is the listing doing?': { placeholder: true },
  'When are the disclosures due?': { facts: ['Seller disclosures due', 'Close of escrow'] },
  'Updated wire instructions, 412 Pine Ave': { you: true },
  'Should we lower the price?': { you: true },
  'Pre-approval letter': {},
  'Appraisal question': { facts: ['Appraisal contingency removal'] },
  'We signed! What happens next?': {},
  'Seller disclosures, 412 Pine Ave': {},
};
await Promise.all(Object.keys(WANT).map(async (subject) => {
  const c = await conversationOf(subject);
  const id = await openDraft(db, c.id, members[DEMO_EMAILS.find((e) => e.subject === subject)!.to], false);
  await runDraft(db, id!);
}));
for (const [subject, want] of Object.entries(WANT))
  await judge(subject, (await conversationOf(subject)).id, members[DEMO_EMAILS.find((e) => e.subject === subject)!.to], want);

// ---- The acceptance script: a client asks, the lender reports, the news is confirmed, the draft is written again.
const arrive = async (key: ScriptKey) => {
  const s = SCRIPTS[key];
  const from = typeof s.from === 'string' ? { name: s.from as string, email: demoAddress(s.from) } : s.from;
  const { conversation_id } = await receiveEmail(db, { member_id: members.maria, from_name: from.name, from_email: from.email, subject: s.subject, body: s.body });
  await runTriage(db, conversation_id);
  return conversation_id;
};
const jenny = await arrive('jenny');
// It may leave a gap or say plainly that there is no confirmed news yet. Both are right.
await judge('Jenny asks, before the lender’s news', jenny, members.maria, { facts: ['Loan contingency removal'] });
check('background in a question is not news', 0, (await getConversation(db, jenny, members.maria, DEMO_TODAY))!.progress.length);
const lender = await arrive('lender');
const news = (await getConversation(db, lender, members.maria, DEMO_TODAY))!;
lines.push('\nLender’s news');
check('deal', dealName(alder), dealName(news.conversation.deal_id));
check('needs_reply', false, news.conversation.needs_reply);
check('completed on', '2026-12-11', news.progress.find((p) => p.value.event === 'completed')?.value.date);
for (const p of news.progress) {
  lines.push(`        "${p.label}" ${p.value.event} ${p.value.date} from "${p.quote}"`);
  if (p.value.date) await decideProgress(db, p.id, { decision: 'confirm' }, { id: members.maria }, DEMO_TODAY);
}
check('old draft flagged', true, (await getConversation(db, jenny, members.maria, DEMO_TODAY))!.draft?.stale);
await runDraft(db, (await openDraft(db, jenny, members.maria, true))!);
await judge('Jenny again, after the lender’s news', jenny, members.maria, { facts: ['ppraisal'] });
await judge('Omar asks for the lowest price', await arrive('price'), members.maria, { you: true });

const runs = (await db.query<{ task: string; n: number; input: number; output: number; avg: number; max: number }>(
  `select task, count(*) as n, sum(input_tokens) as input, sum(output_tokens) as output, avg(latency_ms)::int as avg, max(latency_ms) as max from ai_runs group by task`)).rows;
const second = (await db.query<{ n: number }>(`select count(*) as n from ai_runs where task = 'draft'`)).rows[0].n - 14;
console.log(lines.join('\n'));
console.log(`\nReplies missed: ${missedReplies} of ${needReplies}. Drafts that needed a second try: ${second}.`);
console.log(runs.map((r) => `${r.task}: ${r.n} calls, ${r.input} in, ${r.output} out, average ${r.avg} ms, slowest ${r.max} ms`).join('\n'));
mkdirSync('eval-results', { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
writeFileSync(`eval-results/emails-${stamp}.txt`, lines.join('\n'));
writeFileSync(`eval-results/drafts-${stamp}.md`, review.join('\n'));
console.log(`\n${failures ? `${failures} failed` : 'All correct'}. Drafts to read: eval-results/drafts-${stamp}.md`);
process.exitCode = failures ? 1 : 0;
