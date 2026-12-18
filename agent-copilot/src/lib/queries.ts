import type { Db } from './db.ts';
import { diffDays } from './dates.ts';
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
