import { DRAFT_PROMPT_VERSION, TRIAGE_PROMPT_VERSION, draftReply, triageEmail } from './ai.ts';
import type { Db } from './db.ts';
import { renderDraft } from './drafts.ts';
import type { Draft } from './email-schema.ts';
import { applyTriage, draftInput, openDraft, saveDraft, triageInput } from './emails.ts';
import { logRun } from './extraction-job.ts';

// Demo: these run inside the web process. If the server stops midway, the page offers a retry after 3 minutes.

/** Sorts the newest email of a conversation and, if it needs an answer, writes a draft. */
export async function runTriage(db: Db, conversationId: string): Promise<void> {
  const fail = (code: string) =>
    db.query(`update conversations set triage_status = 'failed', error_code = $2 where id = $1`, [conversationId, code]);
  try {
    const input = await triageInput(db, conversationId);
    if (!input) return;
    let triage = null;
    if (input.candidates.length) {
      const result = await triageEmail(input.context);
      await logRun(db, 'triage', TRIAGE_PROMPT_VERSION, result.run);
      if (!result.ok) return void await fail(result.code);
      triage = result.value;
    }
    const needsReply = await db.transaction((tx) => applyTriage(tx, conversationId, input, triage));
    if (!needsReply) return;
    const { rows } = await db.query<{ assignee_member_id: string }>('select assignee_member_id from conversations where id = $1', [conversationId]);
    const draftId = await openDraft(db, conversationId, rows[0].assignee_member_id, true);
    if (draftId) await runDraft(db, draftId);
  } catch (e) {
    console.error(`sorting ${conversationId} failed`, e);
    await fail('server_error');
  }
}

export async function runDraft(db: Db, draftId: string): Promise<void> {
  const fail = (code: string) =>
    db.query(`update outbound_messages set status = 'failed', error_code = $2 where id = $1 and status = 'generating'`, [draftId, code]);
  try {
    const input = await draftInput(db, draftId);
    if (!input) return;
    const check = (d: Draft) => d.needs_you ? null : renderDraft(d.segments, input.facts);
    const attempt = async (correction?: string) => {
      const result = await draftReply(input.context, correction);
      await logRun(db, 'draft', DRAFT_PROMPT_VERSION, result.run);
      return result;
    };
    let result = await attempt();
    if (!result.ok) return void await fail(result.code);
    let rendered = check(result.value);
    const problems = rendered && [
      rendered.unknown.length && `These fact ids do not exist: ${rendered.unknown.join(', ')}.`,
      rendered.unconfirmed.length && `You wrote these in text segments: ${rendered.unconfirmed.join(', ')}. Use a fact segment, a placeholder, or leave them out.`,
      !rendered.body && 'The reply was empty.',
    ].filter(Boolean).join(' ');
    if (problems) {
      const second = await attempt(`Your first draft broke the rules. ${problems} Write the whole reply again.`);
      if (second.ok) { result = second; rendered = check(second.value); }
    }
    // A wrong fact id cannot be repaired. Leftover dates can: they are already placeholders.
    if (rendered && (rendered.unknown.length || !rendered.body)) return void await fail('ai_invalid');
    await saveDraft(db, draftId, input.facts, result.value, rendered);
  } catch (e) {
    console.error(`draft ${draftId} failed`, e);
    await fail('server_error');
  }
}
