// Runs the REAL OpenAI API on the sample contracts and compares with demo-contracts/expected.json. Costs money.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { CONTRACT_PROMPT_VERSION, extractContract } from '../src/lib/ai.ts';
import { buildProposals, locateQuote, type Milestone } from '../src/lib/documents.ts';
import { pdfPages } from '../src/lib/pdf.ts';

type Expected = {
  file: string; after?: string; acceptance_date?: string; purchase_price_cents?: number;
  deadlines: Record<string, string>; absent?: string[]; parties: Record<string, string>;
};
const expected: Expected[] = JSON.parse(readFileSync('demo-contracts/expected.json', 'utf8'));
const timelines = new Map<string, { acceptance: string | null; milestones: Milestone[] }>();
const report: object[] = [];
let failures = 0;

for (const e of expected) {
  const pdf = readFileSync(`demo-contracts/${e.file}`);
  const result = await extractContract(pdf);
  console.log(`\n${e.file}  (${result.run.latency_ms} ms, ${result.run.input_tokens} in, ${result.run.output_tokens} out, ${result.run.model})`);
  if (!result.ok) { console.log(`  FAIL  ${result.code}`); failures++; report.push({ file: e.file, ...result }); continue; }

  const before = e.after ? timelines.get(e.after) : undefined;
  if (e.after && !before) { console.log(`  FAIL  needs ${e.after} first`); failures++; continue; }
  const pages = await pdfPages(pdf);
  const proposals = buildProposals(result.extraction,
    { acceptance_date: before?.acceptance ?? null, purchase_price_cents: null }, before?.milestones ?? [], []);
  const check = (name: string, want: unknown, got: unknown) => {
    const ok = want === got;
    // A date later than the true one is the dangerous direction: someone could miss a deadline.
    const late = !ok && typeof want === 'string' && typeof got === 'string' && /^\d{4}-/.test(got) && got > want;
    console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${name}: ${got ?? 'missing'}${ok ? '' : ` (expected ${want ?? 'nothing'})`}${late ? '  LATE' : ''}`);
    if (!ok) failures++;
  };
  const value = (key: string) => proposals.find((p) => p.target_key === key)?.value;

  if (e.acceptance_date) check('acceptance_date', e.acceptance_date, value('acceptance_date')?.date ?? undefined);
  if (e.purchase_price_cents) check('purchase_price', e.purchase_price_cents, value('purchase_price')?.cents);
  for (const [kind, date] of Object.entries(e.deadlines)) check(kind, date, value(kind)?.due_date ?? undefined);
  for (const p of proposals) if (p.target === 'milestone' && !(p.target_key in e.deadlines)) check(`${p.target_key} "${p.label}"`, undefined, p.value.due_date);
  for (const [role, name] of Object.entries(e.parties)) check(role, name, value(role)?.name);
  for (const p of proposals) if (!locateQuote(p.quote, p.page, pages)) { console.log(`  FAIL  quote not in document (${p.target_key}): ${p.quote}`); failures++; }

  timelines.set(e.file, {
    acceptance: value('acceptance_date')?.date ?? before?.acceptance ?? null,
    milestones: proposals.filter((p) => p.target === 'milestone').map((p) => ({
      id: '', deal_id: '', kind: p.target_key, label: p.label, due_date: p.value.due_date ?? null, rule: p.value.rule ?? null,
      status: 'pending', completed_on: null, source: e.file,
    })),
  });
  report.push({ file: e.file, run: result.run, extraction: result.extraction });
}

mkdirSync('eval-results', { recursive: true });
const out = `eval-results/contracts-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
writeFileSync(out, JSON.stringify({ prompt: CONTRACT_PROMPT_VERSION, failures, report }, null, 2));
console.log(`\n${failures ? `${failures} failed` : 'All correct'}. Saved ${out}`);
process.exitCode = failures ? 1 : 0;
