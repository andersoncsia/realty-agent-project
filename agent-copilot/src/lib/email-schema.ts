import { z } from 'zod';

export const TriageSchema = z.object({
  deal: z.string().nullable().describe('The ref of the deal this email is about, such as "D1". Null if it cannot be told.'),
  needs_reply: z.boolean(),
  is_urgent: z.boolean(),
  progress: z.array(z.object({
    event: z.enum(['completed', 'scheduled']),
    milestone: z.string().nullable().describe('The ref of the listed milestone that was completed, such as "D1.M2". Null if none matches.'),
    label: z.string().describe('What happened or will happen, 2 to 6 words, no dates or amounts'),
    date: z.string().nullable().describe('YYYY-MM-DD. Null if the email does not say.'),
    quote: z.string().describe('Exact words copied from the newest email'),
  })),
});
export type Triage = z.infer<typeof TriageSchema>;

export const DraftSchema = z.object({
  needs_you: z.string().nullable().describe('One sentence on the decision only the agent can make. Null when a reply can be drafted.'),
  segments: z.array(z.object({
    type: z.enum(['text', 'fact', 'placeholder']),
    value: z.string().describe('text: the words, with their spaces and line breaks. fact: the fact id, such as "F3". placeholder: a short name for the missing information.'),
  })).describe('The reply in order. Empty when needs_you is set.'),
});
export type Draft = z.infer<typeof DraftSchema>;
export type Segment = Draft['segments'][number];
