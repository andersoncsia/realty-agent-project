'use client';

const MESSAGES: Record<string, string> = {
  pending_proposals: 'Confirm or remove every item first.',
  not_reviewable: 'This document is already on the timeline. Refresh to see the latest.',
  date_required: 'Enter a date first.',
  invalid_date: 'That date isn’t valid.',
  invalid_amount: 'Enter an amount above zero.',
  edit_instead: 'Other deadlines are counted from this date, so it can’t be removed. Edit it instead.',
  not_a_pdf: 'That file isn’t a PDF. Choose a PDF contract.',
  file_too_large: 'That file is over 20 MB. Upload a smaller PDF.',
  label_required: 'Name the deadline.',
  not_found: 'This no longer exists. The demo may have been reset.',
  not_retryable: 'This document is already being read.',
  ai_credentials: 'The AI service isn’t connected. Add OPENAI_API_KEY to .env.local, restart the app, then try again.',
  ai_quota: 'The OpenAI account has no credit left. Add credit, then try again.',
  ai_busy: 'The AI service is busy right now. Try again in a minute.',
  ai_unreachable: 'Couldn’t reach the AI service. Check your internet connection, then try again.',
  ai_declined: 'The AI service declined this document. Add the deadlines by hand on the deal page.',
  ai_incomplete: 'The document was too long to read completely. Nothing was saved from it.',
  ai_invalid: 'The document couldn’t be read reliably. Nothing was saved from it.',
  ai_error: 'The AI service rejected the request. The server log has the details.',
  unreadable_pdf: 'This PDF couldn’t be opened. Upload another copy.',
};
export const messageFor = (code: string | null | undefined) =>
  MESSAGES[code ?? ''] ?? 'Something went wrong. Try again.';

/** Calls our API. Throws an Error whose message can be shown as it is. */
export async function call<T = unknown>(path: string, method: string, body?: object | FormData): Promise<T> {
  const form = body instanceof FormData;
  const res = await fetch(`/api/${path}`, {
    method, body: form ? body : body && JSON.stringify(body),
    headers: form || !body ? undefined : { 'content-type': 'application/json' },
  }).catch(() => { throw new Error('Couldn’t reach the app. Check that it’s still running.'); });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(messageFor(json.error?.code));
  return json as T;
}
