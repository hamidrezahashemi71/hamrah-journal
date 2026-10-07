import type { Db } from '../db/connection.ts'
import { migrate, MIGRATIONS_DIR, type BeforeApply } from '../db/migrate.ts'

/**
 * **`migrate()` with `deliberate: true` — because a test *is* the person asking.**
 *
 * `migrate()` refuses to upgrade a database that already has migrations applied unless the caller says
 * a person asked for it (`db/migrate-policy.ts`). That refusal is the whole point: a start at logon, a
 * restart, or `pnpm dev` after a pull must never change his schema on its own.
 *
 * It also, correctly, catches most of this repository's migration tests. They do the thing the policy
 * exists to prevent *on purpose*: take a journal that is already at 0007, point `migrate()` at a
 * directory holding only 0008, and inspect what happened to the rows. That is a deliberate upgrade of
 * an existing database by someone who means it — which is exactly what `deliberate` describes — and the
 * database in question is a `mkdtemp` folder with nothing in it but the fixture the test just wrote.
 *
 * So this exists rather than twenty-five copies of `{ deliberate: true }`, and rather than the
 * alternative that was considered and rejected: keying the refusal on whether the path *is* the real
 * journal. That would have left every test untouched and been weaker in the way that matters — it would
 * protect one folder instead of stating a rule, and a scratch root he cared about (a restored backup,
 * say) would still be migrated by any passing start.
 *
 * **What this does not cover, and where that is covered instead.** Because the tests opt in, they no
 * longer exercise the production default. `db/migrate-policy.test.ts` checks the decision branch by
 * branch, and `main-startup.integration.test.ts` spawns a real `node server/main.ts` against a journal
 * one version behind and asserts it refuses, names the file, and changes nothing. The default is
 * tested there, deliberately, rather than incidentally everywhere.
 */
export function migrateDeliberately(db: Db, dir: string = MIGRATIONS_DIR, beforeApply?: BeforeApply): string[] {
  return beforeApply === undefined
    ? migrate(db, dir, { deliberate: true })
    : migrate(db, dir, { deliberate: true, beforeApply })
}
