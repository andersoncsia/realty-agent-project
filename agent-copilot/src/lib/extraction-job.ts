import { readFile } from 'node:fs/promises';
import { CONTRACT_PROMPT_VERSION, extractContract, type AiRun } from './ai.ts';
import { filePath, type Db } from './db.ts';
import { saveExtraction } from './documents.ts';
import { pdfPages } from './pdf.ts';

/** Demo: runs inside the web process. If the server stops midway, the page offers a retry after 3 minutes. */
export async function runExtraction(db: Db, documentId: string): Promise<void> {
  try {
    const pdf = await readFile(filePath(documentId));
    const pages = await pdfPages(pdf);
    const result = await extractContract(pdf);
    await logRun(db, 'contract', CONTRACT_PROMPT_VERSION, result.run);
    if (result.ok) await saveExtraction(db, documentId, result.value, pages);
    else await fail(db, documentId, result.code);
  } catch (e) {
    console.error(`extraction of ${documentId} failed`, e);
    await fail(db, documentId, 'unreadable_pdf');
  }
}

const fail = (db: Db, id: string, code: string) =>
  db.query(`update documents set status = 'failed', error_code = $2 where id = $1`, [id, code]);

export const logRun = (db: Db, task: string, promptVersion: string, run: AiRun) =>
  db.query(
    `insert into ai_runs (task, model, prompt_version, input_tokens, output_tokens, latency_ms, outcome) values ($1,$2,$3,$4,$5,$6,$7)`,
    [task, run.model, promptVersion, run.input_tokens, run.output_tokens, run.latency_ms, run.outcome]);
