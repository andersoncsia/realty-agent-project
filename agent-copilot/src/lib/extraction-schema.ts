import { z } from 'zod';

export const MILESTONE_LABELS = {
  deposit_due: 'Earnest money deposit due',
  seller_disclosures: 'Seller disclosures due',
  investigation_contingency: 'Investigation contingency removal',
  appraisal_contingency: 'Appraisal contingency removal',
  loan_contingency: 'Loan contingency removal',
  final_walkthrough: 'Final walkthrough',
  close_of_escrow: 'Close of escrow',
} as const;
export const KNOWN_KINDS = Object.keys(MILESTONE_LABELS) as (keyof typeof MILESTONE_LABELS)[];

const source = {
  quote: z.string().describe('Exact text copied from the document, one sentence or less'),
  page: z.number().int().describe('1-based page number where the quote appears'),
};

// The model reports the terms as written. It never reports a calculated date: our code does the arithmetic.
export const ExtractionSchema = z.object({
  document_kind: z.enum(['purchase_agreement', 'counter_offer', 'addendum', 'other']),
  acceptance_date: z.object({ date: z.string().describe('YYYY-MM-DD'), ...source }).nullable()
    .describe('The date the contract was finally accepted by all parties. Null if this document does not state it.'),
  purchase_price: z.object({ amount_dollars: z.number(), ...source }).nullable(),
  deadlines: z.array(z.object({
    kind: z.enum([...KNOWN_KINDS, 'custom']),
    label: z.string().describe('Short name, used only when kind is custom'),
    term_type: z.enum(['after_acceptance', 'before_close', 'fixed']),
    days: z.number().int().nullable().describe('Number of days for after_acceptance and before_close, otherwise null'),
    unit: z.enum(['calendar', 'business']).nullable().describe('calendar unless the text says business days'),
    fixed_date: z.string().nullable().describe('YYYY-MM-DD, only when term_type is fixed'),
    ...source,
  })),
  parties: z.array(z.object({
    role: z.enum(['client', 'lender', 'escrow', 'title', 'other_agent', 'inspector', 'other']),
    name: z.string(),
    organization: z.string().nullable(),
    ...source,
  })),
  unreadable_pages: z.array(z.number().int()),
});
export type Extraction = z.infer<typeof ExtractionSchema>;
