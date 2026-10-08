/**
 * **Whether a start may migrate the database it has just opened.**
 *
 * The rule in one line: **a database being created is migrated; a journal being upgraded is not.**
 * Not by a start at logon, not by a restart, not by `pnpm dev` after a pull, not by a crash-respawn
 * if one is ever added. Only `pnpm db:migrate` upgrades an existing journal, because only a person
 * runs that.
 *
 * ## What actually happened, and what it was not
 *
 * On 2026-10-07 migration 0012 applied itself to the real journal at 11:47:25, before `pnpm verify`
 * had passed. D-290 recorded the mechanism as a crash-and-respawn — *"the wrapper restarts the server
 * when it exits"* — and **that sentence is false**. `scripts/journal-server.cmd` has no loop; its last
 * line is the `exited with %ERRORLEVEL%` echo. Every start/exit pair in `logs/journal-server.log` is an
 * `install-startup.ps1 -Stop` followed by a `-Start`: exit `-1` is `Stop-Process`, and
 * `logs/connector.log` moves start-for-start with it, which a respawn of the server alone cannot do.
 *
 * The real mechanism is **more** ordinary than the recorded one, which is why it is worse: **a
 * deliberate start applied it.** Every start of the journal server was a pending migration waiting to
 * happen, and the only thing between a new `.sql` file and his data was whether someone remembered.
 *
 * ## Why "nothing applied yet" is a different question from "behind"
 *
 * An empty database is not a journal. `makeTempDb` creates one per integration test, `pnpm db:reset`
 * creates one, and a fresh install creates one — in all three there is no data that a migration could
 * damage and no decision for a person to make. Separating *create* from *upgrade* is what lets the
 * refusal be absolute without a single test, script or new machine needing an opt-out.
 *
 * Pure, and separate from `migrate()`, because the decision **is** the fix: it has to be provable
 * branch by branch rather than inferred from a server's behaviour (CLAUDE.md rule 8).
 */

/** What `migrate()` should do about the files it found pending. */
export type MigrationAction =
  /** Nothing is pending. The common case: every ordinary restart. */
  | 'none'
  /** An empty database, so there is no journal to lose. Apply everything. */
  | 'create'
  /** An existing journal, and a person asked for this. Apply, after an image. */
  | 'upgrade'
  /** An existing journal, and nobody asked. Touch nothing and say so. */
  | 'refuse'

export interface MigrationPlan {
  readonly action: MigrationAction
  readonly pending: readonly string[]
}

export interface MigrationInput {
  /** The versions `schema_migrations` already holds. Only whether it is empty matters. */
  readonly applied: readonly string[]
  /** The migration files not in `applied`, in apply order. */
  readonly pending: readonly string[]
  /** True only from `pnpm db:migrate`. Never from an environment variable — see `migrate-cli.ts`. */
  readonly deliberate: boolean
}

export function planMigration({ applied, pending, deliberate }: MigrationInput): MigrationPlan {
  if (pending.length === 0) return { action: 'none', pending }
  if (applied.length === 0) return { action: 'create', pending }
  return { action: deliberate ? 'upgrade' : 'refuse', pending }
}

/**
 * Thrown instead of migrating. `main.ts` prints it and exits; it is never caught and continued past,
 * because a server running against a schema one version behind its code is the failure the startup
 * migration existed to prevent in the first place.
 */
export class MigrationRefused extends Error {}

/**
 * The refusal a person reads, which has one job: say what to type.
 *
 * It deliberately does **not** suggest stopping anything. The advice that used to be here — in
 * `main.ts`' EADDRINUSE text — was `install-startup.ps1 -Stop`, and following it is what killed the
 * journal server *and* the connector twice on 2026-10-07, because `-Stop` acts on both targets
 * (D-291). A message that recommends a destructive remedy for a non-problem is how that happened.
 */
export function refusalMessage({ pending, dbFile }: { pending: readonly string[]; dbFile: string }): string {
  const count = pending.length
  const files = pending.map((file) => `    ${file}`).join('\n')

  return `
  Refusing to migrate this journal.

  ${String(count)} migration${count === 1 ? ' has' : 's have'} not been applied:
${files}

  journal  ${dbFile}

  A start never upgrades an existing journal — only a deliberate command does:

    pnpm db:migrate

  That takes a full copy of the journal first, then applies these and names the copy.
  Run it in the journal's own folder (the one holding package.json), then start the
  journal again the way you normally do — signing out and back in is enough.
  Nothing has been written by this start.
`
}
