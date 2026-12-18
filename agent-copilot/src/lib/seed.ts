import type { PGlite } from '@electric-sql/pglite';

export const DEMO_TODAY = '2026-12-14';

const MEMBERS = [
  ['david', 'David Kim', 'lead'], ['maria', 'Maria Gomez', 'agent'],
  ['kevin', 'Kevin Lee', 'agent'], ['amy', 'Amy Wong', 'assistant'],
] as const;

type Milestone = [kind: string, label: string, due: string | null, done?: string];
type Deal = {
  address: string | null; side: 'buyer' | 'seller'; stage: string; owner: string; with?: string[];
  clients: string[]; parties?: [role: string, name: string, organization: string][]; milestones?: Milestone[];
};

// Everyone and everything here is invented.
const DEALS: Deal[] = [
  { address: '1842 Alder St, Sunnyvale', side: 'buyer', stage: 'under_contract', owner: 'maria', with: ['amy'], clients: ['Jenny Chen', 'Mark Chen'] },
  { address: '77 Bayview Ct, Foster City', side: 'buyer', stage: 'under_contract', owner: 'maria', with: ['amy'], clients: ['Priya Patel'],
    parties: [['lender', 'Olivia Grant', 'Harbor Mortgage'], ['escrow', 'Lisa Park', 'First Coast Escrow'], ['other_agent', 'Sam Okafor', 'Bluewater Realty']],
    milestones: [['loan_contingency', 'Loan contingency removal', '2026-12-04', '2026-12-03'], ['final_walkthrough', 'Final walkthrough', '2026-12-14'], ['close_of_escrow', 'Close of escrow', '2026-12-18']] },
  { address: '412 Pine Ave, San Mateo', side: 'seller', stage: 'under_contract', owner: 'david', with: ['amy'], clients: ['Linh Nguyen'],
    parties: [['escrow', 'Lisa Park', 'First Coast Escrow']],
    milestones: [['deposit_due', 'Earnest money deposit due', '2026-12-10', '2026-12-09'], ['seller_disclosures', 'Seller disclosures due', '2026-12-17'], ['investigation_contingency', 'Investigation contingency removal', '2026-12-21'], ['close_of_escrow', 'Close of escrow', '2027-01-08']] },
  { address: '2210 Mariposa Dr, San Jose', side: 'buyer', stage: 'under_contract', owner: 'kevin', with: ['amy'], clients: ['Ada Okonkwo'] },
  { address: '560 Laurel Way, Redwood City', side: 'seller', stage: 'under_contract', owner: 'kevin', clients: ['Ben Holt', 'Sara Holt'],
    milestones: [['appraisal_contingency', 'Appraisal contingency removal', '2026-12-22'], ['close_of_escrow', 'Close of escrow', '2027-01-15']] },
  { address: '9 Orchard Ln, Los Altos', side: 'seller', stage: 'listed', owner: 'david', clients: ['Grace Lee'] },
  { address: '31 Cedar Ct, Mountain View', side: 'seller', stage: 'listed', owner: 'maria', clients: ['Omar Haddad'] },
  { address: null, side: 'buyer', stage: 'active_search', owner: 'maria', clients: ['Robert Diaz', 'Ana Diaz'] },
  { address: null, side: 'buyer', stage: 'active_search', owner: 'kevin', clients: ['Tessa Morgan'] },
  { address: null, side: 'buyer', stage: 'active_search', owner: 'david', clients: ['Victor Sandoval'] },
];

/** Clears everything and loads the fictional team. Also used by the "Reset demo" button. */
export async function seed(db: PGlite): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.exec(`truncate demo_state, members, contacts, deals, deal_members, deal_parties, documents,
                   milestones, proposals, audit_log, ai_runs restart identity cascade`);
    await tx.query('insert into demo_state (today) values ($1)', [DEMO_TODAY]);

    const members: Record<string, string> = {};
    for (const [key, name, role] of MEMBERS) {
      const { rows } = await tx.query<{ id: string }>(
        'insert into members (key, name, email, role) values ($1,$2,$3,$4) returning id',
        [key, name, `${key}@harborhome.example`, role]);
      members[key] = rows[0].id;
    }

    const contacts = new Map<string, string>();
    const contact = async (name: string, organization: string | null) => {
      if (!contacts.has(name)) {
        const { rows } = await tx.query<{ id: string }>(
          'insert into contacts (name, organization, email) values ($1,$2,$3) returning id',
          [name, organization, `${name.toLowerCase().replace(/\W+/g, '.')}@mail.example`]);
        contacts.set(name, rows[0].id);
      }
      return contacts.get(name)!;
    };

    for (const d of DEALS) {
      const { rows } = await tx.query<{ id: string }>(
        'insert into deals (side, stage, property_address, owner_member_id) values ($1,$2,$3,$4) returning id',
        [d.side, d.stage, d.address, members[d.owner]]);
      const deal = rows[0].id;
      for (const key of d.with ?? []) await tx.query('insert into deal_members values ($1,$2)', [deal, members[key]]);
      for (const name of d.clients)
        await tx.query(`insert into deal_parties values ($1,$2,'client')`, [deal, await contact(name, null)]);
      for (const [role, name, org] of d.parties ?? [])
        await tx.query('insert into deal_parties values ($1,$2,$3)', [deal, await contact(name, org), role]);
      for (const [kind, label, due, done] of d.milestones ?? [])
        await tx.query(
          `insert into milestones (deal_id, kind, label, due_date, status, completed_on, source, confirmed_by)
           values ($1,$2,$3,$4,$5,$6,'Demo data',$7)`,
          [deal, kind, label, due, done ? 'done' : 'pending', done ?? null, members[d.owner]]);
    }
  });
}
