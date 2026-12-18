import { PGlite, type Transaction } from '@electric-sql/pglite';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { seed } from './seed.ts';

export type Db = PGlite;
export type Queryable = Pick<PGlite | Transaction, 'query'>;

export const DATA_DIR = process.env.DEMO_DATA_DIR ?? path.join(process.cwd(), '.data');
export const filePath = (documentId: string) => path.join(DATA_DIR, 'files', `${documentId}.pdf`);

/** A fresh database with the schema applied. Without a directory it lives in memory (tests). */
export async function createDb(dir?: string): Promise<Db> {
  const db = await PGlite.create({
    dataDir: dir,
    // dates stay as the ISO text Postgres returns; bigint columns here are well within the safe range
    parsers: { 1082: (v) => v, 20: (v) => Number(v) },
  });
  // The demo holds only made-up data, so a changed schema means starting over instead of migrating.
  const schema = readFileSync(path.join(process.cwd(), 'db/schema.sql'), 'utf8');
  const version = createHash('sha256').update(schema).digest('hex');
  const { rows } = await db.query<{ v: string | null }>(`select obj_description('public'::regnamespace) as v`);
  if (rows[0].v !== version)
    await db.exec(`drop schema public cascade; create schema public; ${schema}; comment on schema public is '${version}'`);
  return db;
}

// One embedded database per process, kept across hot reloads.
const store = globalThis as unknown as { __demoDb?: Promise<Db> };

export function getDb(): Promise<Db> {
  store.__demoDb ??= (async () => {
    mkdirSync(path.join(DATA_DIR, 'files'), { recursive: true });
    const db = await createDb(path.join(DATA_DIR, 'pg'));
    if (!(await db.query('select 1 from demo_state')).rows.length) await seed(db);
    return db;
  })().catch((e) => { store.__demoDb = undefined; throw e; });
  return store.__demoDb;
}
