import { computeDue, isIsoDate, type Anchors, type Term } from './dates.ts';
import type { Db, Queryable } from './db.ts';
import { MILESTONE_LABELS, type Extraction } from './extraction-schema.ts';

/** A problem the person can act on. `code` is part of the API. */
export class ActionError extends Error {
  code: string;
  status: number;
  constructor(code: string, status = 409) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

type Value = {
  date?: string | null;                                   // acceptance_date
  cents?: number;                                         // purchase_price
  due_date?: string | null; rule?: Term | null;           // milestone
  role?: string; name?: string; organization?: string | null;  // party
};
export type Proposal = {
  id: string; deal_id: string; document_id: string;
  target: 'deal_field' | 'milestone' | 'party'; target_key: string; label: string;
  value: Value; previous_value: Value | null; calculation: string | null;
  quote: string; page: number | null; quote_verified: boolean;
  status: 'pending' | 'confirmed' | 'rejected'; decided_value: Value | null;
};
type NewProposal = Pick<Proposal, 'target' | 'target_key' | 'label' | 'value' | 'quote' | 'page'>
  & Partial<Pick<Proposal, 'previous_value' | 'calculation'>>;
export type Milestone = {
  id: string; deal_id: string; kind: string; label: string; due_date: string | null; rule: Term | null;
  status: 'pending' | 'done' | 'waived'; completed_on: string | null; source: string;
};
type DealRow = { acceptance_date: string | null; purchase_price_cents: number | null };

const normalize = (s: string) =>
  s.normalize('NFKC').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[‐-―]/g, '-').replace(/\s+/g, '').toLowerCase();

/** Finds the quote in the document's own text. Returns the page it is really on, or null. */
export function locateQuote(quote: string, page: number | null, pages: string[]): number | null {
  const needle = normalize(quote);
  if (needle.length < 8) return null;
  const found = pages.flatMap((text, i) => (normalize(text).includes(needle) ? [i + 1] : []));
  return found.includes(page ?? 0) ? page : found[0] ?? null;
}

const dependsOn = (rule: Term | null | undefined, type: 'after_acceptance' | 'before_close') => rule?.type === type;

function toTerm(d: Extraction['deadlines'][number]): Term | null {
  if (d.term_type === 'fixed') return isIsoDate(d.fixed_date) ? { type: 'fixed', date: d.fixed_date } : null;
  return d.days === null || d.days < 0 ? null : { type: d.term_type, days: d.days, unit: d.unit ?? 'calendar' };
}

/** Turns what the model read into items for a person to confirm. Pure: no database, no AI. */
export function buildProposals(
  x: Extraction, deal: DealRow, existing: Milestone[], parties: { role: string; name: string }[],
): NewProposal[] {
  const out: NewProposal[] = [];
  const terms = x.deadlines.map((d) => ({ ...d, term: toTerm(d) }));

  // An addendum changes a contract that was already accepted, so its own signing date is never the acceptance date.
  const canSetAcceptance = x.document_kind === 'purchase_agreement' || x.document_kind === 'counter_offer';
  const accepted = canSetAcceptance && isIsoDate(x.acceptance_date?.date) ? x.acceptance_date : null;
  const acceptance = accepted?.date ?? deal.acceptance_date;
  const needsAcceptance = !acceptance && terms.some((d) => dependsOn(d.term, 'after_acceptance'));
  if ((accepted && accepted.date !== deal.acceptance_date) || needsAcceptance)
    out.push({
      target: 'deal_field', target_key: 'acceptance_date', label: 'Acceptance date',
      value: { date: accepted?.date ?? null },
      previous_value: deal.acceptance_date ? { date: deal.acceptance_date } : null,
      calculation: accepted ? 'Date written in the document' : 'Not found in the document. Enter it to calculate the deadlines.',
      quote: accepted?.quote ?? '', page: accepted?.page ?? null,
    });

  const cents = x.purchase_price ? Math.round(x.purchase_price.amount_dollars * 100) : 0;
  if (x.purchase_price && cents > 0 && cents !== deal.purchase_price_cents)
    out.push({
      target: 'deal_field', target_key: 'purchase_price', label: 'Purchase price', value: { cents },
      previous_value: deal.purchase_price_cents ? { cents: deal.purchase_price_cents } : null,
      quote: x.purchase_price.quote, page: x.purchase_price.page,
    });

  const current = new Map(existing.filter((m) => m.kind !== 'custom').map((m) => [m.kind, m]));
  const closeTerm = terms.find((d) => d.kind === 'close_of_escrow')?.term;
  const close = closeTerm
    ? computeDue(closeTerm, { acceptance, close: null }).due_date
    : current.get('close_of_escrow')?.due_date ?? null;
  const anchors: Anchors = { acceptance, close };

  const seen = new Set<string>();
  for (const d of terms) {
    if (d.kind !== 'custom' && seen.has(d.kind)) continue;
    seen.add(d.kind);
    const label = d.kind === 'custom' ? d.label : MILESTONE_LABELS[d.kind];
    const due = d.term ? computeDue(d.term, anchors)
      : { due_date: null, calculation: 'The date could not be read. Enter it by hand.' };
    const old = current.get(d.kind);
    if (old && old.due_date === due.due_date) continue;
    out.push({
      target: 'milestone', target_key: d.kind, label, value: { due_date: due.due_date, rule: d.term },
      previous_value: old ? { due_date: old.due_date } : null,
      calculation: due.calculation, quote: d.quote, page: d.page,
    });
  }

  // Dates already on the timeline that move because the acceptance or closing date moved.
  const closeSource = terms.find((d) => d.kind === 'close_of_escrow') ?? accepted;
  for (const m of existing) {
    if (seen.has(m.kind) || !m.rule || m.rule.type === 'fixed' || m.status !== 'pending') continue;
    const due = computeDue(m.rule, anchors);
    const source = dependsOn(m.rule, 'after_acceptance') ? accepted : closeSource;
    if (!due.due_date || due.due_date === m.due_date || !source) continue;
    out.push({
      target: 'milestone', target_key: m.kind, label: m.label, value: { due_date: due.due_date, rule: m.rule },
      previous_value: { due_date: m.due_date }, calculation: `Recalculated: ${due.calculation}`,
      quote: source.quote, page: source.page,
    });
  }

  for (const p of x.parties) {
    if (parties.some((e) => e.role === p.role && normalize(e.name) === normalize(p.name))) continue;
    out.push({
      target: 'party', target_key: p.role, label: PARTY_LABELS[p.role],
      value: { role: p.role, name: p.name, organization: p.organization }, quote: p.quote, page: p.page,
    });
  }
  return out;
}

export const PARTY_LABELS: Record<string, string> = {
  client: 'Client', lender: 'Lender', escrow: 'Escrow', title: 'Title', other_agent: 'Other agent',
  inspector: 'Inspector', other: 'Other contact',
};

async function dealState(q: Queryable, dealId: string) {
  const [deal, milestones, parties] = [
    await q.query<DealRow>('select acceptance_date, purchase_price_cents from deals where id = $1', [dealId]),
    await q.query<Milestone>('select * from milestones where deal_id = $1', [dealId]),
    await q.query<{ role: string; name: string }>(
      'select p.role, c.name from deal_parties p join contacts c on c.id = p.contact_id where p.deal_id = $1', [dealId]),
  ];
  return { deal: deal.rows[0], milestones: milestones.rows, parties: parties.rows };
}

export async function saveExtraction(db: Db, documentId: string, x: Extraction, pages: string[]): Promise<void> {
  await db.transaction(async (tx) => {
    const { rows } = await tx.query<{ deal_id: string }>(
      'select deal_id from documents where id = $1 for update', [documentId]);
    const dealId = rows[0].deal_id;
    const { deal, milestones, parties } = await dealState(tx, dealId);
    await tx.query('delete from proposals where document_id = $1', [documentId]);
    for (const [i, p] of buildProposals(x, deal, milestones, parties).entries()) {
      const page = locateQuote(p.quote, p.page, pages);
      await tx.query(
        `insert into proposals (position, deal_id, document_id, target, target_key, label, value, previous_value,
                                calculation, quote, page, quote_verified)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [i, dealId, documentId, p.target, p.target_key, p.label, p.value, p.previous_value ?? null,
          p.calculation ?? null, p.quote, page ?? p.page, page !== null]);
    }
    await tx.query(
      `update documents set status = 'needs_review', kind = $2, unreadable_pages = $3, page_count = $4, error_code = null
       where id = $1`, [documentId, x.document_kind, x.unreadable_pages, pages.length]);
  });
}

async function lockReviewable(tx: Queryable, documentId: string) {
  const { rows } = await tx.query<{ deal_id: string; status: string; filename: string }>(
    'select deal_id, status, filename from documents where id = $1 for update', [documentId]);
  if (!rows.length) throw new ActionError('not_found', 404);
  if (rows[0].status !== 'needs_review') throw new ActionError('not_reviewable');
  return rows[0];
}

export type Decision = { decision: 'confirm' | 'reject' | 'reopen'; date?: string; cents?: number };

export async function decideProposal(db: Db, id: string, d: Decision, memberId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const found = await tx.query<{ document_id: string }>('select document_id from proposals where id = $1', [id]);
    if (!found.rows.length) throw new ActionError('not_found', 404);
    const doc = await lockReviewable(tx, found.rows[0].document_id);
    const all = (await tx.query<Proposal>('select * from proposals where document_id = $1', [found.rows[0].document_id])).rows;
    const p = all.find((x) => x.id === id)!;

    let decided: Value | null = null;
    if (d.decision === 'confirm') decided = confirmedValue(p, d);
    if (d.decision === 'reject' && p.target_key === 'acceptance_date' && all.some((x) => dependsOn(x.value.rule, 'after_acceptance')))
      throw new ActionError('edit_instead', 422);

    const status = { confirm: 'confirmed', reject: 'rejected', reopen: 'pending' }[d.decision];
    await tx.query(
      `update proposals set status = $2, decided_value = $3, decided_by = $4,
              decided_at = case when $4::uuid is null then null else now() end where id = $1`,
      [id, status, decided, d.decision === 'reopen' ? null : memberId]);
    await tx.query(
      `insert into audit_log (actor_member_id, action, entity_type, entity_id, detail) values ($1,$2,'proposal',$3,$4)`,
      [memberId, `proposal.${d.decision}`, id, { label: p.label, proposed: p.value, decided }]);

    if (p.target_key === 'acceptance_date' || p.target_key === 'close_of_escrow')
      await recalculate(tx, found.rows[0].document_id, doc.deal_id);
  });
}

function confirmedValue(p: Proposal, d: Decision): Value {
  if (p.target === 'party') return p.value;
  if (p.target_key === 'purchase_price') {
    const cents = d.cents ?? p.value.cents!;
    if (!Number.isSafeInteger(cents) || cents <= 0) throw new ActionError('invalid_amount', 422);
    return { cents };
  }
  const proposed = p.target === 'milestone' ? p.value.due_date : p.value.date;
  const date = d.date ?? proposed;
  if (!date) throw new ActionError('date_required', 422);
  if (!isIsoDate(date)) throw new ActionError('invalid_date', 422);
  if (p.target === 'deal_field') return { date };
  // A date typed by hand no longer follows the contract's formula.
  return { due_date: date, rule: date === proposed ? p.value.rule : null };
}

/** After an anchor date changes, dependent dates are recomputed and go back to "pending". */
async function recalculate(tx: Queryable, documentId: string, dealId: string): Promise<void> {
  const { deal, milestones } = await dealState(tx, dealId);
  const all = (await tx.query<Proposal>('select * from proposals where document_id = $1', [documentId])).rows;
  const effective = (key: string) => {
    const p = all.find((x) => x.target_key === key);
    return !p || p.status === 'rejected' ? undefined : p.decided_value ?? p.value;
  };
  const anchors: Anchors = {
    acceptance: effective('acceptance_date')?.date ?? deal.acceptance_date,
    close: null,
  };
  const refresh = async (p: Proposal) => {
    const rule = p.value.rule;
    if (!rule || rule.type === 'fixed') return;
    const due = computeDue(rule, anchors);
    if (due.due_date === p.value.due_date) return;
    p.value = { ...p.value, due_date: due.due_date };
    if (p.status === 'confirmed') { p.status = 'pending'; p.decided_value = null; }
    await tx.query(
      `update proposals set value = $2, calculation = $3,
              status = case when status = 'confirmed' then 'pending' else status end,
              decided_value = null,
              decided_by = case when status = 'confirmed' then null else decided_by end
       where id = $1`, [p.id, p.value, due.calculation]);
  };
  const close = all.find((p) => p.target_key === 'close_of_escrow');
  if (close) await refresh(close);   // closing first: the walkthrough depends on it
  anchors.close = effective('close_of_escrow')?.due_date
    ?? milestones.find((m) => m.kind === 'close_of_escrow')?.due_date ?? null;
  for (const p of all) if (p !== close && p.target === 'milestone') await refresh(p);
}

/** Applies every confirmed item in one transaction. This is the only way a document reaches the timeline. */
export async function activateDocument(db: Db, documentId: string, memberId: string): Promise<string> {
  return db.transaction(async (tx) => {
    const doc = await lockReviewable(tx, documentId);
    const { rows } = await tx.query<Proposal>(
      'select * from proposals where document_id = $1 order by position', [documentId]);
    if (rows.some((p) => p.status === 'pending')) throw new ActionError('pending_proposals');

    for (const p of rows) {
      if (p.status !== 'confirmed') continue;
      const v = p.decided_value!;
      if (p.target_key === 'acceptance_date')
        await tx.query('update deals set acceptance_date = $2 where id = $1', [doc.deal_id, v.date]);
      else if (p.target_key === 'purchase_price')
        await tx.query('update deals set purchase_price_cents = $2 where id = $1', [doc.deal_id, v.cents]);
      else if (p.target === 'milestone')
        await tx.query(
          `insert into milestones (deal_id, kind, label, due_date, rule, source, confirmed_by)
           values ($1,$2,$3,$4,$5,$6,$7)
           on conflict (deal_id, kind) where kind <> 'custom' do update
             set due_date = excluded.due_date, rule = excluded.rule, source = excluded.source,
                 confirmed_by = excluded.confirmed_by, updated_at = now()`,
          [doc.deal_id, p.target_key, p.label, v.due_date, v.rule ?? null, doc.filename, memberId]);
      else await addParty(tx, doc.deal_id, v);
    }
    await tx.query(
      `update deals set updated_at = now(),
              stage = case when stage in ('active_search','listed') and acceptance_date is not null
                           then 'under_contract' else stage end where id = $1`, [doc.deal_id]);
    await tx.query(`update documents set status = 'activated', activated_at = now() where id = $1`, [documentId]);
    await tx.query(
      `insert into audit_log (actor_member_id, action, entity_type, entity_id) values ($1,'document.activate','document',$2)`,
      [memberId, documentId]);
    return doc.deal_id;
  });
}

async function addParty(tx: Queryable, dealId: string, v: Value): Promise<void> {
  const match = await tx.query<{ id: string }>(
    `select id from contacts where lower(name) = lower($1) and organization is not distinct from $2`,
    [v.name, v.organization ?? null]);
  const id = match.rows[0]?.id ?? (await tx.query<{ id: string }>(
    'insert into contacts (name, organization) values ($1,$2) returning id', [v.name, v.organization ?? null])).rows[0].id;
  await tx.query('insert into deal_parties values ($1,$2,$3) on conflict do nothing', [dealId, id, v.role]);
}
