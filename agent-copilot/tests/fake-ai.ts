// TEST ONLY. Starts the app on port 3100 against a stand-in for the OpenAI API that returns prepared answers
// for the sample contracts, and simple rule-based ones for emails. It checks that the workflow works. It says nothing about how well the real model reads.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { Draft, Triage } from '../src/lib/email-schema.ts';
import type { Extraction } from '../src/lib/extraction-schema.ts';

const after = (kind: Extraction['deadlines'][number]['kind'], days: number, quote: string, page: number, unit: 'calendar' | 'business' = 'calendar') =>
  ({ kind, label: kind, term_type: 'after_acceptance' as const, days, unit, fixed_date: null, quote, page });

const ANSWERS: Record<string, Extraction> = {
  '1842-alder-purchase-agreement.pdf': {
    document_kind: 'purchase_agreement',
    acceptance_date: { date: '2026-11-28', quote: 'the fully signed agreement was delivered to Buyers on November 28, 2026, which is the date of Acceptance', page: 3 },
    purchase_price: { amount_dollars: 1485000, quote: 'The purchase price is $1,485,000.', page: 1 },
    deadlines: [
      after('deposit_due', 3, 'Buyers shall deliver an initial deposit of $44,550 to the escrow holder within 3 business days after Acceptance.', 1, 'business'),
      after('seller_disclosures', 7, 'Seller shall deliver all required disclosure reports to Buyers within 7 days after Acceptance.', 2),
      after('investigation_contingency', 17, 'Buyers have 17 days after Acceptance to complete inspections and remove this contingency in writing.', 2),
      after('appraisal_contingency', 17, 'Buyers shall remove this contingency within 17 days after Acceptance.', 2),
      after('loan_contingency', 17, 'Buyers shall remove the loan contingency within 17 days after Acceptance.', 2),
      { ...after('final_walkthrough', 5, 'Buyers will inspect the property one last time 5 days before close of escrow.', 2), term_type: 'before_close' },
      { kind: 'close_of_escrow', label: '', term_type: 'fixed', days: null, unit: null, fixed_date: '2026-12-29', quote: 'Escrow shall close on December 29, 2026.', page: 1 },
    ],
    parties: [
      { role: 'lender', name: 'Tom Reyes', organization: 'Bay Lending', quote: 'Lender: Bay Lending. Loan officer: Tom Reyes.', page: 3 },
      { role: 'escrow', name: 'Lisa Park', organization: 'First Coast Escrow', quote: 'Escrow holder: First Coast Escrow, attention Lisa Park.', page: 3 },
      // Deliberately wrong words, to exercise the "not verified" warning.
      { role: 'other_agent', name: 'Dana Whitfield', organization: 'Crest Realty', quote: 'Listing broker is Dana Whitfield of Crest Realty', page: 3 },
    ],
    unreadable_pages: [],
  },
  '1842-alder-addendum-1.pdf': {
    document_kind: 'addendum', acceptance_date: null, purchase_price: null, parties: [], unreadable_pages: [],
    deadlines: [{ kind: 'close_of_escrow', label: '', term_type: 'fixed', days: null, unit: null, fixed_date: '2026-12-28', quote: 'The close of escrow is changed from December 29, 2026 to December 28, 2026.', page: 1 }],
  },
};
const byContent = new Map(Object.entries(ANSWERS).map(([file, answer]) => [readFileSync(`demo-contracts/${file}`).toString('base64'), answer]));

/** Emails: "needs a reply" if there is a question mark; the draft uses the first fact and leaves one gap. */
function answerEmail(task: string, text: string): Triage | Draft {
  const context = JSON.parse(text);
  if (task === 'email_triage')
    return { deal: context.deals[0].ref, needs_reply: context.conversation.at(-1).text.includes('?'), is_urgent: false, progress: [] };
  return { needs_you: null, segments: [
    { type: 'text', value: 'Test reply. ' }, ...(context.facts.length ? [{ type: 'fact' as const, value: 'F1' }] : []),
    { type: 'text', value: ' Still to come: ' }, { type: 'placeholder', value: 'missing detail' },
  ] };
}

const server = createServer(async (req, res) => {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  const body = JSON.parse(raw);
  const [first] = body.input[0].content;
  const answer = first.type === 'input_file' ? byContent.get(first.file_data.split('base64,')[1]) : answerEmail(body.text.format.name, first.text);
  await new Promise((r) => setTimeout(r, 1500));
  res.writeHead(answer ? 200 : 400, { 'content-type': 'application/json' });
  res.end(JSON.stringify(answer
    ? { id: 'resp_test', object: 'response', created_at: 0, status: 'completed', model: body.model, error: null, incomplete_details: null,
        output: [{ id: 'msg_test', type: 'message', role: 'assistant', status: 'completed',
          content: [{ type: 'output_text', text: JSON.stringify(answer), annotations: [] }] }],
        usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 } }
    : { error: { type: 'invalid_request_error', message: 'No prepared answer for this PDF' } }));
});
server.listen(0, '127.0.0.1', () => {
  const { port } = server.address() as { port: number };
  const app = spawn('node_modules/.bin/next', ['dev', '-H', '127.0.0.1', '-p', '3100'], {
    stdio: 'inherit',
    env: { ...process.env, OPENAI_BASE_URL: `http://127.0.0.1:${port}/v1`, OPENAI_API_KEY: 'test', DEMO_DATA_DIR: '.data/test' },
  });
  for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => app.kill(s));
  app.on('exit', (code) => process.exit(code ?? 0));
});
