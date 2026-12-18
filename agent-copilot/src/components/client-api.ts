'use client';
import { messageFor } from './messages.ts';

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
