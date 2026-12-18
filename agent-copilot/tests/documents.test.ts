import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDb, type Db } from '../src/lib/db.ts';
import { seed } from '../src/lib/seed.ts';
import { activateDocument, decideProposal, saveExtraction, type Proposal } from '../src/lib/documents.ts';
import type { Extraction } from '../src/lib/extraction-schema.ts';

const PAGES = [
  'Purchase price: $1,485,000. Initial deposit due within 3 business days after Acceptance.',
  'Loan contingency: 17 days after Acceptance. Close of escrow: December 29, 2026. Final walk-through 5 days before close of escrow.',
  'Accepted on November 28, 2026.',
];

function purchaseAgreement(): Extraction {
  return {
    document_kind: 'purchase_agreement',
    acceptance_date: { date: '2026-11-28', quote: 'Accepted on November 28, 2026.', page: 3 },
    purchase_price: { amount_dollars: 1485000, quote: 'Purchase price: $1,485,000.', page: 1 },
    deadlines: [
      { kind: 'deposit_due', label: 'Deposit', term_type: 'after_acceptance', days: 3, unit: 'business', fixed_date: null, quote: 'Initial deposit due within 3 business days after Acceptance.', page: 1 },
      { kind: 'loan_contingency', label: 'Loan', term_type: 'after_acceptance', days: 17, unit: 'calendar', fixed_date: null, quote: 'Loan contingency: 17 days after Acceptance.', page: 2 },
      { kind: 'final_walkthrough', label: 'Walk-through', term_type: 'before_close', days: 5, unit: 'calendar', fixed_date: null, quote: 'Final walk-through 5 days before close of escrow.', page: 2 },
      { kind: 'close_of_escrow', label: 'Close', term_type: 'fixed', days: null, unit: null, fixed_date: '2026-12-29', quote: 'Close of escrow: December 29, 2026.', page: 2 },
    ],
    parties: [{ role: 'lender', name: 'Tom Reyes', organization: 'Bay Lending', quote: 'this text is not in the document', page: 1 }],
    unreadable_pages: [],
  };
}

async function setup() {
  const db = await createDb();
  await seed(db);
  const deal = (await db.query<{ id: string }>(`select id from deals where property_address like '1842 Alder%'`)).rows[0].id;
  const member = (await db.query<{ id: string }>(`select id from members where key = 'maria'`)).rows[0].id;
  return { db, deal, member };
}

async function addDocument(db: Db, deal: string, member: string, extraction: Extraction, name = 'rpa.pdf') {
  const { rows } = await db.query<{ id: string }>(
    `insert into documents (deal_id, filename, sha256, uploaded_by) values ($1,$2,$2,$3) returning id`, [deal, name, member]);
  await saveExtraction(db, rows[0].id, extraction, PAGES);
  return rows[0].id;
}

const proposals = async (db: Db, doc: string) =>
  (await db.query<Proposal>('select * from proposals where document_id = $1 order by position', [doc])).rows;
const byKey = (ps: Proposal[], key: string) => ps.find((p) => p.target_key === key)!;
const milestones = async (db: Db, deal: string) =>
  Object.fromEntries((await db.query<{ kind: string; due_date: string }>(
    'select kind, due_date from milestones where deal_id = $1', [deal])).rows.map((m) => [m.kind, m.due_date]));

async function confirmAll(db: Db, doc: string, member: string) {
  for (let guard = 0; guard < 50; guard++) {
    const next = (await proposals(db, doc)).find((p) => p.status === 'pending');
    if (!next) return;
    await decideProposal(db, next.id, { decision: 'confirm' }, member);
  }
  assert.fail('proposals never settled');
}

test('dates are calculated by code and quotes are checked against the document', async () => {
  const { db, deal, member } = await setup();
  const ps = await proposals(db, await addDocument(db, deal, member, purchaseAgreement()));
  assert.equal(byKey(ps, 'deposit_due').value.due_date, '2026-12-02');
  assert.equal(byKey(ps, 'loan_contingency').value.due_date, '2026-12-15');
  assert.equal(byKey(ps, 'final_walkthrough').value.due_date, '2026-12-24');
  assert.equal(byKey(ps, 'loan_contingency').quote_verified, true);
  assert.equal(byKey(ps, 'lender').quote_verified, false);
});

test('red line: nothing reaches the timeline before every item is decided', async () => {
  const { db, deal, member } = await setup();
  const doc = await addDocument(db, deal, member, purchaseAgreement());
  assert.deepEqual(await milestones(db, deal), {});
  await assert.rejects(activateDocument(db, doc, member), /pending_proposals/);
  assert.deepEqual(await milestones(db, deal), {});
});

test('red line: rejected items never reach the timeline', async () => {
  const { db, deal, member } = await setup();
  const doc = await addDocument(db, deal, member, purchaseAgreement());
  await decideProposal(db, byKey(await proposals(db, doc), 'loan_contingency').id, { decision: 'reject' }, member);
  await confirmAll(db, doc, member);
  await activateDocument(db, doc, member);
  const ms = await milestones(db, deal);
  assert.equal(ms.loan_contingency, undefined);
  assert.equal(ms.close_of_escrow, '2026-12-29');
  const { rows } = await db.query<{ purchase_price_cents: number; acceptance_date: string }>('select * from deals where id = $1', [deal]);
  assert.equal(rows[0].purchase_price_cents, 148500000);
  assert.equal(rows[0].acceptance_date, '2026-11-28');
});

test('correcting the acceptance date recalculates dependents and asks again', async () => {
  const { db, deal, member } = await setup();
  const doc = await addDocument(db, deal, member, purchaseAgreement());
  await decideProposal(db, byKey(await proposals(db, doc), 'loan_contingency').id, { decision: 'confirm' }, member);
  await decideProposal(db, byKey(await proposals(db, doc), 'acceptance_date').id, { decision: 'confirm', date: '2026-11-30' }, member);
  const loan = byKey(await proposals(db, doc), 'loan_contingency');
  assert.equal(loan.value.due_date, '2026-12-17');
  assert.equal(loan.status, 'pending');
});

test('correcting the closing date moves the walk-through', async () => {
  const { db, deal, member } = await setup();
  const doc = await addDocument(db, deal, member, purchaseAgreement());
  await decideProposal(db, byKey(await proposals(db, doc), 'close_of_escrow').id, { decision: 'confirm', date: '2027-01-05' }, member);
  assert.equal(byKey(await proposals(db, doc), 'final_walkthrough').value.due_date, '2026-12-31');
});

test('without an acceptance date, dependent deadlines cannot be confirmed', async () => {
  const { db, deal, member } = await setup();
  const doc = await addDocument(db, deal, member, { ...purchaseAgreement(), acceptance_date: null });
  const ps = await proposals(db, doc);
  assert.equal(byKey(ps, 'loan_contingency').value.due_date, null);
  await assert.rejects(decideProposal(db, byKey(ps, 'loan_contingency').id, { decision: 'confirm' }, member), /date_required/);
  // The reviewer gets a place to fill it in, and that unlocks the rest.
  await decideProposal(db, byKey(ps, 'acceptance_date').id, { decision: 'confirm', date: '2026-11-28' }, member);
  assert.equal(byKey(await proposals(db, doc), 'loan_contingency').value.due_date, '2026-12-15');
});

test('an addendum shows what changed, including dates that follow from it', async () => {
  const { db, deal, member } = await setup();
  const first = await addDocument(db, deal, member, purchaseAgreement());
  await confirmAll(db, first, member);
  await activateDocument(db, first, member);

  const addendum = await addDocument(db, deal, member, {
    document_kind: 'addendum', acceptance_date: null, purchase_price: null, parties: [], unreadable_pages: [],
    deadlines: [{ kind: 'close_of_escrow', label: 'Close', term_type: 'fixed', days: null, unit: null, fixed_date: '2026-12-28', quote: 'x', page: 1 }],
  }, 'addendum.pdf');
  const ps = await proposals(db, addendum);
  assert.deepEqual(ps.map((p) => p.target_key).sort(), ['close_of_escrow', 'final_walkthrough']);
  assert.equal(byKey(ps, 'close_of_escrow').previous_value!.due_date, '2026-12-29');
  assert.equal(byKey(ps, 'final_walkthrough').value.due_date, '2026-12-23');
  assert.equal((await milestones(db, deal)).close_of_escrow, '2026-12-29', 'old date stays until confirmed');

  await confirmAll(db, addendum, member);
  await activateDocument(db, addendum, member);
  const ms = await milestones(db, deal);
  assert.equal(ms.close_of_escrow, '2026-12-28');
  assert.equal(ms.final_walkthrough, '2026-12-23');
  assert.equal(ms.loan_contingency, '2026-12-15');
});

test('an activated document is closed for changes', async () => {
  const { db, deal, member } = await setup();
  const doc = await addDocument(db, deal, member, purchaseAgreement());
  await confirmAll(db, doc, member);
  await activateDocument(db, doc, member);
  await assert.rejects(activateDocument(db, doc, member), /not_reviewable/);
  await assert.rejects(decideProposal(db, (await proposals(db, doc))[0].id, { decision: 'reject' }, member), /not_reviewable/);
});

// Seen in a real evaluation run: the model reported the addendum's signing date as the contract's acceptance date,
// which pushed every deadline later. Later is the dangerous direction.
test('red line: an addendum cannot move the acceptance date', async () => {
  const { db, deal, member } = await setup();
  const first = await addDocument(db, deal, member, purchaseAgreement());
  await confirmAll(db, first, member);
  await activateDocument(db, first, member);
  const addendum = await addDocument(db, deal, member, {
    document_kind: 'addendum', purchase_price: null, parties: [], unreadable_pages: [],
    acceptance_date: { date: '2026-12-11', quote: 'Signed by all parties on December 11, 2026.', page: 1 },
    deadlines: [{ kind: 'close_of_escrow', label: 'Close', term_type: 'fixed', days: null, unit: null, fixed_date: '2026-12-28', quote: 'x', page: 1 }],
  }, 'addendum.pdf');
  assert.deepEqual((await proposals(db, addendum)).map((p) => p.target_key).sort(), ['close_of_escrow', 'final_walkthrough']);
});
