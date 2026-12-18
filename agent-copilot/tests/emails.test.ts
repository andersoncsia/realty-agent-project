import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDb, type Db } from '../src/lib/db.ts';
import { SCRIPTS } from '../src/lib/demo-emails.ts';
import { buildFacts, openPlaceholders, renderDraft } from '../src/lib/drafts.ts';
import type { Draft, Triage } from '../src/lib/email-schema.ts';
import {
  applyTriage, decideProgress, draftInput, editDraft, linkToDeal, openDraft, receiveEmail, saveDraft, sendDraft, setNeedsReply, triageInput,
} from '../src/lib/emails.ts';
import { getConversation, listConversations } from '../src/lib/queries.ts';
import { demoAddress, seed } from '../src/lib/seed.ts';

const TODAY = '2026-12-14';
const nothing: Triage = { deal: null, needs_reply: false, is_urgent: false, progress: [] };

async function setup() {
  const db = await createDb();
  await seed(db);
  const id = async (sql: string, arg: string) => (await db.query<{ id: string }>(sql, [arg])).rows[0].id;
  const member = (key: string) => id('select id from members where key = $1', key);
  const deal = (address: string) => id(`select id from deals where property_address like $1 || '%'`, address);
  return { db, maria: await member('maria'), david: await member('david'), amy: await member('amy'), deal };
}

async function arrive(db: Db, member: string, from: string, body: string, triage: Partial<Triage> = {}, subject = 'Hello') {
  const { conversation_id } = await receiveEmail(db, { member_id: member, from_name: from, from_email: demoAddress(from), subject, body });
  const input = (await triageInput(db, conversation_id))!;
  await applyTriage(db, conversation_id, input, input.candidates.length ? { ...nothing, ...triage } : null);
  return { id: conversation_id, input };
}

async function draft(db: Db, conversation: string, member: string, segments: Draft['segments']) {
  const id = (await openDraft(db, conversation, member, true))!;
  const input = (await draftInput(db, id))!;
  await saveDraft(db, id, input.facts, { needs_you: null, segments }, renderDraft(segments, input.facts));
  return id;
}
const row = async (db: Db, id: string) =>
  (await db.query<{ status: string; body: string; version: number; open_placeholders: string[] }>('select * from outbound_messages where id = $1', [id])).rows[0];
const progressOf = async (db: Db, conversation: string) =>
  (await db.query<{ id: string; label: string; quote_verified: boolean }>(
    `select p.* from proposals p join emails e on e.id = p.email_id where e.conversation_id = $1 and p.status = 'pending'`, [conversation])).rows;
const text = (value: string) => ({ type: 'text' as const, value });

test('red line: mail from an unknown sender is private, is not sent to the AI, and only gets a suggestion', async () => {
  const { db, maria, david, deal } = await setup();
  const { id, input } = await arrive(db, maria, 'Nadia Brooks', SCRIPTS.stranger.body, {}, SCRIPTS.stranger.subject);
  assert.deepEqual(input.candidates, []);
  const mine = (await getConversation(db, id, maria, TODAY))!;
  assert.equal(mine.conversation.deal_id, null);
  assert.equal(mine.conversation.suggested_deal_id, await deal('1842 Alder'));
  assert.equal(await getConversation(db, id, david, TODAY), null);
  assert.ok(!(await listConversations(db, david, TODAY)).some((c) => c.id === id));
  await assert.rejects(linkToDeal(db, id, await deal('1842 Alder'), false, david), /not_found/);
});

test('linking by hand shares the conversation and can remember the sender', async () => {
  const { db, maria, david, deal } = await setup();
  const alder = await deal('1842 Alder');
  const { id } = await arrive(db, maria, 'Nadia Brooks', 'hi');
  await linkToDeal(db, id, alder, true, maria);
  assert.equal((await getConversation(db, id, david, TODAY))!.conversation.deal_id, alder);
  assert.deepEqual((await arrive(db, maria, 'Nadia Brooks', 'again', {}, 'Another subject')).input.candidates, [alder]);
});

test('a sender on several deals is linked only when the choice is one of those deals', async () => {
  const { db, david, deal } = await setup();
  const unsure = await arrive(db, david, 'Lisa Park', 'General news', { deal: null, needs_reply: true });
  assert.equal(unsure.input.candidates.length, 2);
  assert.equal((await getConversation(db, unsure.id, david, TODAY))!.conversation.deal_id, null);
  const invented = await arrive(db, david, 'Lisa Park', 'x', { deal: 'D9' }, 'Other');
  assert.equal((await getConversation(db, invented.id, david, TODAY))!.conversation.deal_id, null);
  const pine = await deal('412 Pine');
  const ref = Object.keys(unsure.input.refs).find((r) => unsure.input.refs[r] === pine)!;
  const clear = await arrive(db, david, 'Lisa Park', 'About Pine', { deal: ref }, 'Pine');
  assert.equal((await getConversation(db, clear.id, david, TODAY))!.conversation.deal_id, pine);
});

test('red line: news from an email reaches the timeline only after a person confirms it', async () => {
  const { db, maria, deal } = await setup();
  const alder = await deal('1842 Alder');
  const { id } = await arrive(db, maria, 'Jenny Chen', 'The appraisal was completed on Friday.', {
    progress: [{ event: 'completed', milestone: null, label: 'Appraisal completed', date: '2026-12-11', quote: 'The appraisal was completed on Friday.' }],
  });
  const count = async () => (await db.query('select * from milestones where deal_id = $1', [alder])).rows.length;
  const [p] = await progressOf(db, id);
  assert.equal(p.quote_verified, true);
  assert.equal(await count(), 0);
  await assert.rejects(decideProgress(db, p.id, { decision: 'confirm', date: '2026-12-20' }, { id: maria }, TODAY), /future_completion/);
  assert.equal(await count(), 0);
  await decideProgress(db, p.id, { decision: 'confirm' }, { id: maria }, TODAY);
  assert.equal(await count(), 1);
  await assert.rejects(decideProgress(db, p.id, { decision: 'confirm' }, { id: maria }, TODAY), /already_decided/);
});

test('red line: an email cannot move a contract date', async () => {
  const { db, maria, deal } = await setup();
  const bayview = await deal('77 Bayview');
  const first = await arrive(db, maria, 'Olivia Grant', 'x');
  const close = (await db.query<{ id: string }>(`select id from milestones where deal_id = $1 and kind = 'close_of_escrow'`, [bayview])).rows[0].id;
  const ref = Object.keys(first.input.refs).find((r) => first.input.refs[r] === close)!;
  const { id } = await arrive(db, maria, 'Olivia Grant', 'Let us close on January 5.', {
    progress: [
      { event: 'scheduled', milestone: ref, label: 'Close of escrow', date: '2027-01-05', quote: 'Let us close on January 5.' },
      { event: 'scheduled', milestone: null, label: 'Close of escrow', date: '2027-01-05', quote: 'Let us close on January 5.' },
    ],
  }, 'Closing');
  assert.deepEqual(await progressOf(db, id), []);
});

test('facts are filled in by code; dates and amounts written by the model become placeholders', () => {
  const facts = buildFacts({ purchase_price_cents: 148500000 }, [
    { kind: 'loan_contingency', label: 'Loan contingency removal', status: 'pending', due_date: '2026-12-15', completed_on: null },
  ], 'client');
  const ok = renderDraft([text('It is due '), { type: 'fact', value: 'F2' }, text('. The price is '), { type: 'fact', value: 'F1' }, text('.')], facts);
  assert.equal(ok.body, 'It is due Tuesday, December 15. The price is $1,485,000.');
  assert.deepEqual([ok.unknown, ok.unconfirmed], [[], []]);
  const bad = renderDraft([text('We close December 20 at 3 pm for $1.5 million, or next week. You may ask me. '), { type: 'fact', value: 'F9' }], facts);
  assert.deepEqual(bad.unconfirmed, ['December 20', '3 pm', '$1.5 million', 'next week']);
  assert.deepEqual(bad.unknown, ['F9']);
  assert.equal(openPlaceholders(bad.body).length, 4);
});

test('the other side of the deal never gets our price or progress as facts', () => {
  const ms = [
    { kind: 'custom', label: 'Final loan approval', status: 'done' as const, due_date: null, completed_on: '2026-12-11' },
    { kind: 'close_of_escrow', label: 'Close of escrow', status: 'pending' as const, due_date: '2026-12-18', completed_on: null },
  ];
  for (const role of ['other_agent', 'other'])
    assert.deepEqual(buildFacts({ purchase_price_cents: 1 }, ms, role).map((f) => f.label), ['Close of escrow']);
  assert.equal(buildFacts({ purchase_price_cents: 1 }, ms, 'client').length, 3);
});

test('red line: a reply is sent only by its author, without placeholders, and once', async () => {
  const { db, maria, david } = await setup();
  const { id } = await arrive(db, maria, 'Jenny Chen', 'Any news?', { needs_reply: true });
  const d = await draft(db, id, maria, [text('Hi Jenny, I expect it by '), { type: 'placeholder', value: 'report date' }, text('.')]);
  const { body, version, open_placeholders } = await row(db, d);
  assert.deepEqual(open_placeholders, ['report date']);
  await assert.rejects(sendDraft(db, d, { body, version }, maria), /unresolved_placeholders/);
  await assert.rejects(sendDraft(db, d, { body: 'Hi', version }, david), /not_found/);
  await assert.rejects(sendDraft(db, d, { body: ' ', version }, maria), /empty_reply/);
  await assert.rejects(db.query(`update outbound_messages set status = 'sent', open_placeholders = '{}' where id = $1`, [d]), /human_approved/);
  assert.equal((await row(db, d)).status, 'ready');

  await sendDraft(db, d, { body: 'Hi Jenny, by Friday.', version }, maria);
  await assert.rejects(sendDraft(db, d, { body: 'Hi', version: version + 1 }, maria), /draft_closed/);
  const { conversation, emails } = (await getConversation(db, id, maria, TODAY))!;
  assert.equal(conversation.needs_reply, false);
  assert.equal(emails.filter((e) => e.direction === 'outbound').length, 1);
});

test('two people editing: the older version is refused', async () => {
  const { db, maria } = await setup();
  const { id } = await arrive(db, maria, 'Jenny Chen', 'Any news?', { needs_reply: true });
  const d = await draft(db, id, maria, [text('Hi')]);
  assert.equal(await editDraft(db, d, 'Hi Jenny', 1, maria), 2);
  await assert.rejects(editDraft(db, d, 'Hello', 1, maria), /version_conflict/);
  await assert.rejects(sendDraft(db, d, { body: 'Hello', version: 1 }, maria), /version_conflict/);
});

test('a draft written before the facts changed is flagged and needs an explicit choice', async () => {
  const { db, maria } = await setup();
  const jenny = await arrive(db, maria, 'Jenny Chen', 'Any news on the appraisal?', { needs_reply: true });
  const d = await draft(db, jenny.id, maria, [text('No news yet.')]);
  const news = await arrive(db, maria, 'Mark Chen', 'The appraisal is done.', {
    progress: [{ event: 'completed', milestone: null, label: 'Appraisal completed', date: '2026-12-11', quote: 'The appraisal is done.' }] });
  assert.equal((await getConversation(db, jenny.id, maria, TODAY))!.draft!.stale, false);
  await decideProgress(db, (await progressOf(db, news.id))[0].id, { decision: 'confirm' }, { id: maria }, TODAY);
  assert.equal((await getConversation(db, jenny.id, maria, TODAY))!.draft!.stale, true);
  await assert.rejects(sendDraft(db, d, { body: 'No news yet.', version: 1 }, maria), /stale_draft/);

  const again = await draft(db, jenny.id, maria, [text('It was completed on '), { type: 'fact', value: 'F1' }, text('.')]);
  assert.equal((await row(db, d)).status, 'skipped');
  assert.equal((await row(db, again)).body, 'It was completed on Friday, December 11.');
});

test('a follow-up joins the same conversation, and sorting can be corrected by hand', async () => {
  const { db, maria } = await setup();
  const a = await arrive(db, maria, 'Jenny Chen', 'Question?', { needs_reply: true }, 'Appraisal');
  const d = await draft(db, a.id, maria, [text('Hi')]);
  await setNeedsReply(db, a.id, false, maria);
  assert.equal((await row(db, d)).status, 'skipped');
  await setNeedsReply(db, a.id, true, maria);
  assert.ok(await openDraft(db, a.id, maria, false));
  assert.equal(await openDraft(db, a.id, maria, false), null, 'only one open draft');
  assert.equal((await arrive(db, maria, 'Jenny Chen', 'One more thing', {}, 'Re: Appraisal')).id, a.id);
});
