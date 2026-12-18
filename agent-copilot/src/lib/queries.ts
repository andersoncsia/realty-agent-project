import type { Db } from './db.ts';
import { diffDays } from './dates.ts';
import type { Fact } from './drafts.ts';
import { isStale } from './emails.ts';
import type { Milestone, Proposal } from './documents.ts';

export type DealSummary = {
  id: string; side: 'buyer' | 'seller'; stage: string; property_address: string | null; owner: string; owner_member_id: string;
  clients: string; collaborators: string | null; purchase_price_cents: number | null; acceptance_date: string | null;
  milestone_count: number; next_label: string | null; next_due: string | null; review_document_id: string | null; is_mine: boolean;
};

export async function listDeals(db: Db, memberId: string, dealId?: string): Promise<DealSummary[]> {
  const { rows } = await db.query<DealSummary>(
    `select d.*, split_part(o.name, ' ', 1) as owner,
            (select string_agg(c.name, ', ' order by c.name) from deal_parties p join contacts c on c.id = p.contact_id
              where p.deal_id = d.id and p.role = 'client') as clients,
            (select string_agg(split_part(m.name, ' ', 1), ', ') from deal_members x join members m on m.id = x.member_id
              where x.deal_id = d.id) as collaborators,
            (select count(*) from milestones m where m.deal_id = d.id) as milestone_count,
            n.label as next_label, n.due_date as next_due,
            (select id from documents x where x.deal_id = d.id and x.status = 'needs_review'
              order by created_at desc limit 1) as review_document_id,
            (d.owner_member_id = $1 or exists (select 1 from deal_members x where x.deal_id = d.id and x.member_id = $1)) as is_mine
       from deals d
       join members o on o.id = d.owner_member_id
       left join lateral (select label, due_date from milestones m
                           where m.deal_id = d.id and m.status = 'pending' and m.due_date is not null
                           order by due_date limit 1) n on true
      where ($2::uuid is null or d.id = $2)
      order by n.due_date nulls last, d.property_address nulls last`, [memberId, dealId ?? null]);
  return rows;
}

export const dealTitle = (d: Pick<DealSummary, 'property_address' | 'clients'>) => d.property_address ?? `${d.clients} (searching)`;

export type DocumentRow = {
  id: string; deal_id: string; filename: string; kind: string; status: 'extracting' | 'needs_review' | 'activated' | 'failed';
  page_count: number | null; unreadable_pages: number[]; error_code: string | null; stalled: boolean;
};
const DOCUMENT_COLUMNS = `id, deal_id, filename, kind, status, page_count, unreadable_pages, error_code,
  (status = 'extracting' and extraction_started_at < now() - interval '3 minutes') as stalled`;

export async function getDeal(db: Db, id: string, memberId: string) {
  const [deal] = await listDeals(db, memberId, id);
  if (!deal) return null;
  const milestones = (await db.query<Milestone>(
    'select * from milestones where deal_id = $1 order by due_date nulls last, label', [id])).rows;
  const parties = (await db.query<{ role: string; name: string; organization: string | null }>(
    `select p.role, c.name, c.organization from deal_parties p join contacts c on c.id = p.contact_id
      where p.deal_id = $1 order by p.role = 'client' desc, p.role, c.name`, [id])).rows;
  const documents = (await db.query<DocumentRow>(
    `select ${DOCUMENT_COLUMNS} from documents where deal_id = $1 order by created_at desc`, [id])).rows;
  return { deal, milestones, parties, documents };
}

export async function getDocument(db: Db, id: string) {
  const { rows } = await db.query<DocumentRow>(`select ${DOCUMENT_COLUMNS} from documents where id = $1`, [id]);
  if (!rows.length) return null;
  const proposals = (await db.query<Proposal>('select * from proposals where document_id = $1 order by position', [id])).rows;
  return { document: rows[0], proposals };
}

export type Deadline = { id: string; label: string; due_date: string; deal_id: string; title: string; clients: string; days: number };

/** Open deadlines on deals this person owns or helps with, from overdue to a week ahead. */
export async function myDeadlines(db: Db, memberId: string, today: string): Promise<Deadline[]> {
  const deals = new Map((await listDeals(db, memberId)).filter((d) => d.is_mine).map((d) => [d.id, d]));
  const { rows } = await db.query<{ id: string; label: string; due_date: string; deal_id: string }>(
    `select id, label, due_date, deal_id from milestones
      where status = 'pending' and due_date <= $1::date + 7 order by due_date, label`, [today]);
  return rows.filter((m) => deals.has(m.deal_id)).map((m) => {
    const deal = deals.get(m.deal_id)!;
    return { ...m, title: dealTitle(deal), clients: deal.clients, days: diffDays(today, m.due_date) };
  });
}

export type ConversationRow = {
  id: string; deal_id: string | null; suggested_deal_id: string | null; subject: string; from_name: string; from_email: string;
  at: string; needs_reply: boolean; urgent: boolean; triage_status: 'pending' | 'done' | 'failed'; stalled: boolean; error_code: string | null;
  assignee_member_id: string; assignee: string; mine: boolean; in_my_mailbox: boolean; title: string | null; progress_count: number;
};
export type Tab = 'reply' | 'urgent' | 'fyi' | 'unassigned';

/** The one rule on who sees what: a conversation without a deal exists only for the members whose mailbox it is in. */
const VISIBLE = '(c.deal_id is not null or $1 = any(c.member_ids))';
const LOCAL = `at time zone 'America/Los_Angeles', 'YYYY-MM-DD"T"HH24:MI'`;

async function conversations(db: Db, memberId: string, today: string, where: string, args: unknown[] = []): Promise<ConversationRow[]> {
  const { rows } = await db.query<ConversationRow>(
    `select c.id, c.deal_id, c.suggested_deal_id, c.subject, c.needs_reply, c.triage_status, c.error_code, c.assignee_member_id,
            e.from_name, e.from_email, to_char(c.last_email_at ${LOCAL}) as at, split_part(a.name, ' ', 1) as assignee,
            (c.triage_status = 'pending' and c.triage_started_at < now() - interval '3 minutes') as stalled,
            c.assignee_member_id = $1 as mine, $1 = any(c.member_ids) as in_my_mailbox,
            (c.needs_reply and (c.is_urgent or exists (select 1 from milestones m
              where m.deal_id = c.deal_id and m.status = 'pending' and m.due_date <= $2::date + 3))) as urgent,
            coalesce(d.property_address, (select string_agg(k.name, ', ' order by k.name) || ' (searching)' from deal_parties p
              join contacts k on k.id = p.contact_id where p.deal_id = d.id and p.role = 'client')) as title,
            (select count(*) from proposals p join emails x on x.id = p.email_id
              where x.conversation_id = c.id and p.status = 'pending') as progress_count
       from conversations c
       join members a on a.id = c.assignee_member_id
       left join deals d on d.id = c.deal_id
       join lateral (select from_name, from_email from emails m where m.conversation_id = c.id and m.direction = 'inbound'
                      order by sent_at desc limit 1) e on true
      where ${VISIBLE} and ${where} order by c.last_email_at desc`, [memberId, today, ...args]);
  return rows;
}

export const listConversations = (db: Db, memberId: string, today: string) => conversations(db, memberId, today,
  `($1 = any(c.member_ids) or d.owner_member_id = $1 or exists (select 1 from deal_members x where x.deal_id = d.id and x.member_id = $1))`);
export const dealConversations = (db: Db, dealId: string, memberId: string, today: string) =>
  conversations(db, memberId, today, 'c.deal_id = $3', [dealId]);

export const inTab = (c: ConversationRow, tab: Tab) => {
  if (tab === 'unassigned') return !c.deal_id;
  if (tab === 'fyi') return !!c.deal_id && !(c.needs_reply && c.mine);
  return !!c.deal_id && c.needs_reply && c.mine && (tab === 'reply' || c.urgent);
};

export type EmailRow = { id: string; direction: 'inbound' | 'outbound'; from_name: string; from_email: string; to_email: string; at: string; body_text: string };
export type Progress = {
  id: string; label: string; quote: string; quote_verified: boolean; from_name: string; milestone_label: string | null;
  value: { event: 'completed' | 'scheduled'; milestone_id: string | null; date: string | null };
};
export type DraftView = {
  id: string; deal_id: string; to_email: string; facts: Fact[]; facts_seen: string; body: string; no_draft_reason: string | null;
  status: 'generating' | 'ready' | 'failed'; error_code: string | null; version: number; stalled: boolean; stale: boolean;
};

const PROGRESS = `select p.id, p.label, p.quote, p.quote_verified, p.value, e.from_name, m.label as milestone_label
  from proposals p join emails e on e.id = p.email_id left join milestones m on m.id = (p.value->>'milestone_id')::uuid
  where p.status = 'pending'`;

export const dealProgress = async (db: Db, dealId: string) =>
  (await db.query<Progress>(`${PROGRESS} and p.deal_id = $1 order by e.sent_at, p.position`, [dealId])).rows;

export async function getConversation(db: Db, id: string, memberId: string, today: string) {
  const [conversation] = await conversations(db, memberId, today, 'c.id = $3', [id]);
  if (!conversation) return null;
  const emails = (await db.query<EmailRow>(
    `select id, direction, from_name, from_email, to_email, to_char(sent_at ${LOCAL}) as at, body_text
       from emails where conversation_id = $1 order by sent_at`, [id])).rows;
  const progress = (await db.query<Progress>(`${PROGRESS} and e.conversation_id = $1 order by e.sent_at, p.position`, [id])).rows;
  const [found] = (await db.query<DraftView>(
    `select id, deal_id, to_email, facts, facts_seen, body, no_draft_reason, status, error_code, version,
            (status = 'generating' and created_at < now() - interval '3 minutes') as stalled
       from outbound_messages where conversation_id = $1 and status in ('generating','ready','failed')`, [id])).rows;
  return { conversation, emails, progress, draft: found ? { ...found, stale: await isStale(db, found) } : null };
}
