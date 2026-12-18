import { diffDays, formatDate, isIsoDate } from './dates.ts';
import type { Db, Queryable } from './db.ts';
import { ActionError, locateQuote, type Milestone } from './documents.ts';
import { buildFacts, factsKey, openPlaceholders, type Fact, type Rendered } from './drafts.ts';
import type { Draft, Triage } from './email-schema.ts';

const ZONE = `at time zone 'America/Los_Angeles'`;
const baseSubject = (s: string) => s.replace(/^(\s*(re|fwd?):)+/i, '').trim();

type Conversation = {
  id: string; deal_id: string | null; member_ids: string[]; subject: string; needs_reply: boolean; assignee_member_id: string;
};
type Email = { id: string; direction: 'inbound' | 'outbound'; from_name: string; from_email: string; at: string; body_text: string };
type DealInfo = { id: string; side: string; stage: string; property_address: string | null; purchase_price_cents: number | null };

/** Demo clock: 9:00 on the demo's date, or one minute after the latest email if that is later. */
async function demoTime(q: Queryable): Promise<string> {
  const { rows } = await q.query<{ t: string }>(
    `select greatest((select today + time '09:00' from demo_state) ${ZONE},
                     (select max(sent_at) + interval '1 minute' from emails))::text as t`);
  return rows[0].t;
}

export type NewEmail = { member_id: string; from_name: string; from_email: string; subject: string; body: string; at?: string };

/** Stores an email in one member's mailbox. It stays private to that member until it is linked to a deal. */
export async function receiveEmail(q: Queryable, e: NewEmail): Promise<{ conversation_id: string; email_id: string }> {
  const at = e.at ?? await demoTime(q);
  const from = e.from_email.trim().toLowerCase();
  const { rows: same } = await q.query<{ id: string; subject: string }>(
    `select c.id, c.subject from conversations c where $1 = any(c.member_ids)
        and exists (select 1 from emails m where m.conversation_id = c.id and m.direction = 'inbound' and m.from_email = $2)`,
    [e.member_id, from]);
  let id = same.find((c) => baseSubject(c.subject).toLowerCase() === baseSubject(e.subject).toLowerCase())?.id;
  if (id) await q.query(
    `update conversations set triage_status = 'pending', triage_started_at = now(), error_code = null,
            last_email_at = greatest(last_email_at, $2::timestamptz) where id = $1`, [id, at]);
  else id = (await q.query<{ id: string }>(
    `insert into conversations (member_ids, subject, assignee_member_id, last_email_at) values (array[$1::uuid], $2, $1, $3) returning id`,
    [e.member_id, e.subject, at])).rows[0].id;
  const { rows } = await q.query<{ id: string }>(
    `insert into emails (conversation_id, direction, from_name, from_email, to_email, sent_at, body_text)
     select $1, 'inbound', $2, $3, m.email, $4, $5 from members m where m.id = $6 returning id`,
    [id, e.from_name, from, at, e.body, e.member_id]);
  return { conversation_id: id, email_id: rows[0].id };
}

const dealsOf = async (q: Queryable, ids: string[]) =>
  (await q.query<DealInfo>(
    'select id, side, stage, property_address, purchase_price_cents from deals where id = any($1) order by property_address nulls last, id', [ids])).rows;
const peopleOf = async (q: Queryable, dealId: string) =>
  (await q.query<{ role: string; name: string; organization: string | null; email: string | null }>(
    `select p.role, c.name, c.organization, c.email from deal_parties p join contacts c on c.id = p.contact_id
      where p.deal_id = $1 order by p.role, c.name`, [dealId])).rows;
const milestonesOf = async (q: Queryable, dealId: string) =>
  (await q.query<Milestone>('select * from milestones where deal_id = $1 order by due_date nulls last, label', [dealId])).rows;
const emailsOf = async (q: Queryable, conversationId: string) =>
  (await q.query<Email>(
    `select id, direction, from_name, from_email, to_char(sent_at ${ZONE}, 'YYYY-MM-DD') as at, body_text
       from emails where conversation_id = $1 order by sent_at`, [conversationId])).rows;
const getConversation = async (q: Queryable, id: string) =>
  (await q.query<Conversation>('select * from conversations where id = $1', [id])).rows[0];

const forModel = (emails: Email[]) =>
  emails.slice(-6).map((e) => ({ from: e.from_name, ours: e.direction === 'outbound', sent: formatDate(e.at), text: e.body_text.slice(0, 8000) }));

export type TriageInput = {
  emailId: string;
  candidates: string[];        // deal ids. Empty: the sender is unknown, so nothing is sent to the AI and nothing is shared.
  refs: Record<string, string>; // what the model calls a deal or milestone -> our id
  context: object;
};

/** Decides by email address which deals are possible. An unknown sender never reaches a deal without a person. */
export async function triageInput(q: Queryable, conversationId: string): Promise<TriageInput | null> {
  const c = await getConversation(q, conversationId);
  if (!c) return null;
  const emails = await emailsOf(q, c.id);
  const newest = emails.findLast((e) => e.direction === 'inbound')!;
  const ids = c.deal_id ? [c.deal_id] : (await q.query<{ id: string }>(
    `select distinct d.id from deals d join deal_parties p on p.deal_id = d.id join contacts k on k.id = p.contact_id
      where k.email = $1 and d.stage in ('active_search','listed','under_contract')`, [newest.from_email])).rows.map((r) => r.id);
  const refs: Record<string, string> = {};
  const deals = [];
  for (const [i, d] of (await dealsOf(q, ids)).entries()) {
    const ref = `D${i + 1}`;
    refs[ref] = d.id;
    const people = await peopleOf(q, d.id);
    deals.push({
      ref, address: d.property_address, side: d.side, stage: d.stage,
      people: people.map((p) => ({ role: p.role, name: p.name, organization: p.organization, is_sender: p.email === newest.from_email })),
      milestones: (await milestonesOf(q, d.id)).map((m, j) => {
        refs[`${ref}.M${j + 1}`] = m.id;
        return { ref: `${ref}.M${j + 1}`, label: m.label, status: m.status, date: m.completed_on ?? m.due_date };
      }),
    });
  }
  const upToNewest = emails.slice(0, emails.indexOf(newest) + 1);
  return { emailId: newest.id, candidates: ids, refs, context: { subject: c.subject, deals, conversation: forModel(upToNewest) } };
}

/** Finds a deal whose street is named in the text. Only ever a suggestion shown to the mailbox owner. */
async function suggestDeal(q: Queryable, text: string): Promise<string | null> {
  const { rows } = await q.query<{ id: string; property_address: string }>(
    `select id, property_address from deals where property_address is not null and stage in ('listed','under_contract')`);
  const hits = rows.filter((d) => text.toLowerCase().includes(d.property_address.split(',')[0].toLowerCase()));
  return hits.length === 1 ? hits[0].id : null;
}

const sameLabel = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Saves the sorting. `triage` is null when the AI was not asked. Returns whether a reply draft is needed. */
export async function applyTriage(q: Queryable, conversationId: string, input: TriageInput, triage: Triage | null): Promise<boolean> {
  const { rows } = await q.query<{ body_text: string; subject: string }>(
    `select m.body_text, c.subject from emails m join conversations c on c.id = m.conversation_id where m.id = $1 and c.id = $2`,
    [input.emailId, conversationId]);
  if (!rows.length) return false;   // the demo was reset meanwhile
  const { body_text: body, subject } = rows[0];
  const dealId = !triage ? null
    : input.candidates.length === 1 ? input.candidates[0]
    : input.candidates.find((id) => id === input.refs[triage.deal ?? '']) ?? null;
  const needsReply = !!triage?.needs_reply;
  await q.query(
    `update conversations set deal_id = $2, suggested_deal_id = $3, needs_reply = $4, is_urgent = $5, triage_status = 'done', error_code = null where id = $1`,
    [conversationId, dealId, dealId ? null : await suggestDeal(q, `${subject}\n${body}`), needsReply, needsReply && !!triage?.is_urgent]);
  if (!dealId || !triage) return false;

  const milestones = await milestonesOf(q, dealId);
  const { rows: waiting } = await q.query<{ label: string }>(
    `select label from proposals where deal_id = $1 and email_id is not null and status = 'pending'`, [dealId]);
  for (const [i, p] of triage.progress.entries()) {
    const target = milestones.find((m) => m.id === input.refs[p.milestone ?? '']);
    // Contract dates change only through a signed document, so an email can never move a milestone's date.
    if (target && (p.event === 'scheduled' || target.status === 'done')) continue;
    const label = (target?.label ?? p.label).trim();
    if (!label || waiting.some((w) => sameLabel(w.label, label))) continue;
    if (!target && milestones.some((m) => sameLabel(m.label, label) && (m.status === 'done' || p.event === 'scheduled'))) continue;
    const value = { event: p.event, milestone_id: target?.id ?? null, date: isIsoDate(p.date) ? p.date : null };
    await q.query(
      `insert into proposals (position, deal_id, email_id, target, target_key, label, value, quote, quote_verified)
       values ($1,$2,$3,'milestone','progress',$4,$5,$6,$7)`,
      [i, dealId, input.emailId, label, value, p.quote, locateQuote(p.quote, 1, [body]) !== null]);
  }
  return needsReply;
}

export type ProgressDecision = { decision: 'confirm' | 'reject'; date?: string };

/** Confirming news from an email puts it on the timeline at once. */
export async function decideProgress(db: Db, id: string, d: ProgressDecision, member: { id: string }, today: string): Promise<void> {
  await db.transaction(async (tx) => {
    const { rows } = await tx.query<{ deal_id: string; label: string; status: string; from_name: string; at: string;
      value: { event: 'completed' | 'scheduled'; milestone_id: string | null; date: string | null } }>(
      `select p.deal_id, p.label, p.status, p.value, e.from_name, to_char(e.sent_at ${ZONE}, 'YYYY-MM-DD') as at
         from proposals p join emails e on e.id = p.email_id where p.id = $1 for update of p`, [id]);
    const p = rows[0];
    if (!p) throw new ActionError('not_found', 404);
    if (p.status !== 'pending') throw new ActionError('already_decided');
    const date = d.date ?? p.value.date;
    if (d.decision === 'confirm') {
      if (!date) throw new ActionError('date_required', 422);
      if (!isIsoDate(date)) throw new ActionError('invalid_date', 422);
      const done = p.value.event === 'completed';
      if (done && diffDays(today, date) > 0) throw new ActionError('future_completion', 422);
      const source = `Email from ${p.from_name}, ${formatDate(p.at, false)}`;
      if (p.value.milestone_id)
        await tx.query(
          `update milestones set status = 'done', completed_on = $2, confirmed_by = $3, updated_at = now() where id = $1`,
          [p.value.milestone_id, date, member.id]);
      else
        await tx.query(
          `insert into milestones (deal_id, kind, label, due_date, status, completed_on, source, confirmed_by) values ($1,'custom',$2,$3,$4,$5,$6,$7)`,
          [p.deal_id, p.label, date, done ? 'done' : 'pending', done ? date : null, source, member.id]);
    }
    await tx.query(
      `update proposals set status = $2, decided_value = $3, decided_by = $4, decided_at = now() where id = $1`,
      [id, d.decision === 'confirm' ? 'confirmed' : 'rejected', d.decision === 'confirm' ? { ...p.value, date } : null, member.id]);
    await tx.query(
      `insert into audit_log (actor_member_id, action, entity_type, entity_id, detail) values ($1,$2,'proposal',$3,$4)`,
      [member.id, `progress.${d.decision}`, id, { label: p.label, proposed: p.value, date }]);
  });
}

/** Only someone who has the conversation in their own mailbox may share it with the team or move it. */
export async function linkToDeal(db: Db, id: string, dealId: string, remember: boolean, memberId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const c = await getConversation(tx, id);
    if (!c || !c.member_ids.includes(memberId)) throw new ActionError('not_found', 404);
    if (!(await tx.query('select 1 from deals where id = $1', [dealId])).rows.length) throw new ActionError('not_found', 404);
    if (c.deal_id === dealId) return;
    await tx.query(`delete from proposals where status = 'pending' and email_id in (select id from emails where conversation_id = $1)`, [id]);
    await closeDraft(tx, id);
    await tx.query(
      `update conversations set deal_id = $2, suggested_deal_id = null, needs_reply = false, triage_status = 'pending',
              triage_started_at = now(), error_code = null where id = $1`, [id, dealId]);
    if (remember) {
      const sender = (await emailsOf(tx, id)).findLast((e) => e.direction === 'inbound')!;
      const { rows } = await tx.query<{ id: string }>(
        `insert into contacts (name, email) values ($1,$2) on conflict (email) do update set email = excluded.email returning id`,
        [sender.from_name, sender.from_email]);
      await tx.query(
        `insert into deal_parties select $1, $2, 'other' where not exists (select 1 from deal_parties where deal_id = $1 and contact_id = $2)`,
        [dealId, rows[0].id]);
    }
    await tx.query(
      `insert into audit_log (actor_member_id, action, entity_type, entity_id, detail) values ($1,'conversation.link','conversation',$2,$3)`,
      [memberId, id, { from: c.deal_id, to: dealId, remember }]);
  });
}

const closeDraft = (q: Queryable, conversationId: string) =>
  q.query(`update outbound_messages set status = 'skipped' where conversation_id = $1 and status in ('generating','ready','failed')`, [conversationId]);

/** Corrects the sorting by hand, in either direction. */
export async function setNeedsReply(db: Db, id: string, needsReply: boolean, memberId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const c = await getConversation(tx, id);
    if (!c?.deal_id || c.assignee_member_id !== memberId) throw new ActionError('not_found', 404);
    await tx.query('update conversations set needs_reply = $2 where id = $1', [id, needsReply]);
    if (!needsReply) await closeDraft(tx, id);
  });
}

async function dealFacts(q: Queryable, dealId: string, readerEmail: string) {
  const [deal] = await dealsOf(q, [dealId]);
  const people = await peopleOf(q, dealId);
  const reader = people.find((p) => p.email === readerEmail);
  return { deal, people, role: reader?.role ?? 'other', facts: buildFacts(deal, await milestonesOf(q, dealId), reader?.role ?? 'other') };
}

/** Opens a draft for the person who owes the reply. Returns null when one is already there. */
export async function openDraft(db: Db, conversationId: string, memberId: string, replace: boolean): Promise<string | null> {
  return db.transaction(async (tx) => {
    const c = await getConversation(tx, conversationId);
    if (!c?.deal_id || c.assignee_member_id !== memberId) throw new ActionError('not_found', 404);
    if (!c.needs_reply) throw new ActionError('no_reply_needed');
    if (replace) await closeDraft(tx, conversationId);
    const to = (await emailsOf(tx, conversationId)).findLast((e) => e.direction === 'inbound')!.from_email;
    const { rows } = await tx.query<{ id: string }>(
      `insert into outbound_messages (deal_id, conversation_id, author_member_id, to_email, subject) values ($1,$2,$3,$4,$5)
       on conflict do nothing returning id`, [c.deal_id, conversationId, memberId, to, `Re: ${baseSubject(c.subject)}`]);
    return rows[0]?.id ?? null;
  });
}

export type DraftInput = { facts: Fact[]; context: object };

export async function draftInput(q: Queryable, draftId: string): Promise<DraftInput | null> {
  const { rows } = await q.query<{ deal_id: string; conversation_id: string; to_email: string; name: string; role: string; style: string; today: string }>(
    `select o.deal_id, o.conversation_id, o.to_email, m.name, m.role, m.style, (select today from demo_state) as today
       from outbound_messages o join members m on m.id = o.author_member_id where o.id = $1`, [draftId]);
  const o = rows[0];
  if (!o) return null;
  const { deal, people, role, facts } = await dealFacts(q, o.deal_id, o.to_email);
  const emails = await emailsOf(q, o.conversation_id);
  return {
    facts,
    context: {
      today: formatDate(o.today),
      member: { name: o.name, role: o.role, style: o.style },
      reader: { name: emails.findLast((e) => e.direction === 'inbound')!.from_name, role },
      deal: { side: deal.side, address: deal.property_address, stage: deal.stage,
        people: people.map((p) => ({ role: p.role, name: p.name, organization: p.organization })) },
      facts: facts.map(({ id, label, status, value }) => ({ id, label, status, value })),
      conversation: forModel(emails),
    },
  };
}

export const saveDraft = (q: Queryable, id: string, facts: Fact[], draft: Draft, rendered: Rendered | null) => q.query(
  `update outbound_messages set status = 'ready', ai_segments = $2, facts = $3, facts_seen = $4, body = $5, open_placeholders = $6,
          no_draft_reason = $7, error_code = null where id = $1 and status = 'generating'`,
  // Wrapped in JSON text: the driver would read a plain array as a Postgres array.
  [id, JSON.stringify(draft.segments), JSON.stringify(rendered?.used ?? []), factsKey(facts), rendered?.body ?? '',
    openPlaceholders(rendered?.body ?? ''), rendered ? null : draft.needs_you]);

type DraftRow = {
  id: string; deal_id: string; conversation_id: string; author_member_id: string; to_email: string; status: string;
  facts_seen: string; body: string; version: number; no_draft_reason: string | null;
};

async function lockDraft(tx: Queryable, id: string, memberId: string, version: number): Promise<DraftRow> {
  const { rows } = await tx.query<DraftRow>('select * from outbound_messages where id = $1 for update', [id]);
  if (!rows.length || rows[0].author_member_id !== memberId) throw new ActionError('not_found', 404);
  if (!['ready', 'failed'].includes(rows[0].status)) throw new ActionError('draft_closed');
  if (rows[0].version !== version) throw new ActionError('version_conflict');
  return rows[0];
}

export async function editDraft(db: Db, id: string, body: string, version: number, memberId: string): Promise<number> {
  return db.transaction(async (tx) => {
    await lockDraft(tx, id, memberId, version);
    const { rows } = await tx.query<{ version: number }>(
      'update outbound_messages set body = $2, open_placeholders = $3, version = version + 1 where id = $1 returning version',
      [id, body, openPlaceholders(body)]);
    return rows[0].version;
  });
}

/** True when something confirmed about the deal changed after the draft was written. */
export async function isStale(q: Queryable, d: Pick<DraftRow, 'deal_id' | 'to_email' | 'facts_seen' | 'status'>): Promise<boolean> {
  return d.status === 'ready' && factsKey((await dealFacts(q, d.deal_id, d.to_email)).facts) !== d.facts_seen;
}

/** Demo: marks the reply as sent. No email leaves this computer. Only a person's click gets here. */
export async function sendDraft(
  db: Db, id: string, d: { body: string; version: number; accept_stale?: boolean }, memberId: string,
): Promise<void> {
  await db.transaction(async (tx) => {
    const draft = await lockDraft(tx, id, memberId, d.version);
    if (!d.body.trim()) throw new ActionError('empty_reply', 422);
    if (openPlaceholders(d.body).length) throw new ActionError('unresolved_placeholders', 422);
    if (!d.accept_stale && await isStale(tx, draft)) throw new ActionError('stale_draft');
    const at = await demoTime(tx);
    await tx.query(
      `update outbound_messages set status = 'sent', body = $2, open_placeholders = '{}', approved_by = $3, sent_at = $4, version = version + 1 where id = $1`,
      [id, d.body, memberId, at]);
    await tx.query(
      `insert into emails (conversation_id, direction, from_name, from_email, to_email, sent_at, body_text)
       select $1, 'outbound', name, email, $2, $3, $4 from members where id = $5`,
      [draft.conversation_id, draft.to_email, at, d.body, memberId]);
    await tx.query('update conversations set needs_reply = false, last_email_at = $2 where id = $1', [draft.conversation_id, at]);
    await tx.query(
      `insert into audit_log (actor_member_id, action, entity_type, entity_id, detail) values ($1,'reply.send','outbound_message',$2,$3)`,
      [memberId, id, { to: draft.to_email, accepted_older_facts: !!d.accept_stale }]);
  });
}
