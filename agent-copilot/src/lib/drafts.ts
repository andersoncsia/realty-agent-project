import { formatDate } from './dates.ts';
import type { Milestone } from './documents.ts';
import type { Segment } from './email-schema.ts';
import { KNOWN_KINDS } from './extraction-schema.ts';

// Drafts are built from confirmed facts. The model only says where a fact goes; the value is filled in here.

/** `value` goes into the email. `text` is the line the person sees next to the draft. */
export type Fact = { id: string; label: string; status: string; value: string; text: string };

const longDate = (iso: string) =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric' }).format(Date.parse(`${iso}T00:00:00Z`));

/** Roles on our client's side of the deal. Anyone else only gets the contract deadlines both sides already have. */
const OUR_SIDE = ['client', 'lender', 'escrow', 'title'];

export function buildFacts(
  deal: { purchase_price_cents: number | null }, milestones: Pick<Milestone, 'kind' | 'label' | 'status' | 'due_date' | 'completed_on'>[], readerRole: string,
): Fact[] {
  const ours = OUR_SIDE.includes(readerRole);
  const facts: Omit<Fact, 'id'>[] = [];
  if (ours && deal.purchase_price_cents) {
    const value = `$${(deal.purchase_price_cents / 100).toLocaleString('en-US')}`;
    facts.push({ label: 'Purchase price', status: 'confirmed', value, text: `Purchase price: ${value}` });
  }
  for (const m of milestones) {
    if (!ours && !(m.status === 'pending' && (KNOWN_KINDS as string[]).includes(m.kind))) continue;
    const date = m.status === 'done' ? m.completed_on : m.status === 'pending' ? m.due_date : null;
    if (!date) continue;
    const status = m.status === 'done' ? 'completed on' : m.kind === 'custom' ? 'set for' : 'due or planned for';
    facts.push({ label: m.label, status, value: longDate(date), text: `${m.label}: ${m.status === 'done' ? 'done ' : ''}${formatDate(date, false)}` });
  }
  return facts.map((f, i) => ({ id: `F${i + 1}`, ...f }));
}

/** Changes when anything confirmed about the deal changes, so an older draft can be flagged. */
export const factsKey = (facts: Fact[]) => facts.map((f) => f.text).join('\n');

const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const NUMBER = '(?:\\d+|one|two|three|four|five|six|seven|eight|nine|ten|a few|a couple of)';
const UNCONFIRMED = new RegExp([
  '\\$\\s?\\d[\\d,.]*\\d?(?:\\s?(?:k|m|million|thousand)\\b)?',
  '\\b(?:mon|tues|wednes|thurs|fri|satur|sun)days?\\b',
  `\\b${MONTH}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?\\b`, '\\bthe\\s+\\d{1,2}(?:st|nd|rd|th)\\b',
  '\\b\\d{4}-\\d{2}-\\d{2}\\b', '\\b\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?\\b',
  '\\b\\d{1,2}(?::\\d{2})?\\s?[ap]\\.?m\\b', '\\b\\d+(?:\\.\\d+)?\\s?%',
  `\\b${NUMBER}\\s+(?:business\\s+|calendar\\s+)?(?:hour|day|week|month)s?\\b`,
  '\\b(?:today|tomorrow|tonight|yesterday|(?:next|this|last)\\s+(?:week(?:end)?|month))\\b',
].join('|'), 'gi');

export const placeholder = (label: string) => `[confirm: ${label.replace(/[[\]\s]+/g, ' ').trim() || 'missing information'}]`;
export const openPlaceholders = (body: string) => [...new Set([...body.matchAll(/\[confirm: ([^\]]+)\]/g)].map((m) => m[1]))];

export type Rendered = { body: string; used: Fact[]; unknown: string[]; unconfirmed: string[] };

/** Fills in the facts. Any date or amount the model wrote by itself becomes a placeholder for the person to check. */
export function renderDraft(segments: Segment[], facts: Fact[]): Rendered {
  const byId = new Map(facts.map((f) => [f.id, f]));
  const used = new Set<Fact>();
  const unknown: string[] = [], unconfirmed: string[] = [];
  const body = segments.map((s) => {
    if (s.type === 'placeholder') return placeholder(s.value);
    if (s.type === 'text') return s.value.replace(UNCONFIRMED, (hit) => { unconfirmed.push(hit); return placeholder(hit); });
    const fact = byId.get(s.value.trim());
    if (!fact) { unknown.push(s.value); return ''; }
    used.add(fact);
    return fact.value;
  }).join('').trim();
  return { body, used: [...used], unknown, unconfirmed };
}
