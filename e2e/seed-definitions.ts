import fs from 'node:fs'

import { openDb } from '../server/db/connection.ts'
import { assertPlainDirectory, e2eRootFrom, e2eShardRoot } from '../server/db/e2e-root.ts'
import { dataPathsOf } from '../server/db/paths.ts'
import { defineForEveryNewAccount } from '../server/test-support/temp-db.ts'

/**
 * **Every account a spec creates takes the two definitions every journal held before migration 0027** — XAUUSD at
 * two decimals and US30 at one (INSTR-1).
 *
 * Since 0027 a definition is one account's, written once from that account's own terminal, and a new account has
 * none. Nearly every spec here creates an account and then types an XAUUSD plan, about something else entirely — and
 * the e2e server has no connector to define a symbol from. So this shard's throwaway journal gets the same test-only
 * trigger the integration tests' databases get (`server/test-support/temp-db.ts`), installed once, rather than
 * sixty specs each learning to define an instrument first. **No migration creates it and the server has no path that
 * does**: a real journal's new account starts with nothing, which `define-instrument.spec.ts` asserts through the
 * real sync panel with the definitions mocked away.
 *
 * ## Which file, and why it can never be his
 *
 * The root comes from `e2e-root.ts` and nothing else — the one module that knows which folders are test journals.
 * With the shard launcher's `HAMRAH_DATA_ROOT` set it is `e2eRootFrom`, which refuses every folder but `data-e2e`
 * and its `s1`…`s8`; with nothing set (a bare `pnpm test:e2e:one`) it is shard 1, the same fallback
 * `test-ports.ts` gives the server. `assertPlainDirectory` then refuses a link or a junction onto anywhere else.
 * `health.setup.ts` calls this only after the answering server has said it is writing to that same folder.
 *
 * A second connection beside the server's is ordinary under WAL: the trigger is one schema statement, the server's
 * connection picks the new schema up on its next statement, and this one is closed before the first spec runs.
 */
export function shardJournalRoot(env: NodeJS.ProcessEnv = process.env): string {
  const root = (env.HAMRAH_DATA_ROOT ?? '').trim() === '' ? e2eShardRoot(1) : e2eRootFrom(env)
  assertPlainDirectory(root)
  return root
}

export function seedDefinitions(root: string = shardJournalRoot()): string {
  const { dbFile } = dataPathsOf(root)
  // The server created and migrated it when it started. Opening a path that is not there would CREATE an empty
  // database beside nothing — so a missing file is a refusal, never a quiet success.
  if (!fs.existsSync(dbFile)) throw new Error(`${dbFile} does not exist: the test server has not created this shard's journal`)

  const db = openDb(dbFile)
  try {
    defineForEveryNewAccount(db)
  } finally {
    db.close()
  }
  return dbFile
}
