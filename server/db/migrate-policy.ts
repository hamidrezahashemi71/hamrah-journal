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
  /**
   * **A journal AHEAD of this code** (DEPLOY-1, D-970): it records a migration newer than any file this checkout has. Old code on
   * a newer schema reads and writes it wrongly and says nothing, so it is refused like `refuse` — whoever asks, a start or
   * `pnpm db:migrate`. It happens after a rollback that did not put the pre-migration image back, or a development tree's
   * `db:migrate` run against his journal: either way the remedy is a person's, never this code's.
   */
  | 'ahead'

export interface MigrationPlan {
  readonly action: MigrationAction
  readonly pending: readonly string[]
  /** Only on `ahead`: the versions the journal holds that are newer than this checkout's newest file. */
  readonly unknown?: readonly string[]
}

export interface MigrationInput {
  /** The versions `schema_migrations` already holds. Only whether it is empty matters. */
  readonly applied: readonly string[]
  /** The migration files not in `applied`, in apply order. */
  readonly pending: readonly string[]
  /** The versions in `applied` newer than this checkout's newest file (`newerThanCode`) — the code is older than the journal. */
  readonly unknown: readonly string[]
  /** True only from `pnpm db:migrate`. Never from an environment variable — see `migrate-cli.ts`. */
  readonly deliberate: boolean
}

/**
 * **The journal's versions that sort after this checkout's newest migration file** — the ones this code cannot know.
 *
 * "After the newest", not "without a file": the stepped migration tests point `migrate()` at a folder holding only the
 * next file (`test-support/migrate.ts`), on purpose, and a journal at 0007 is not ahead of a folder holding 0008. The
 * cases this exists for are all "newer": a rollback to an older commit (journal at 0067, code ending at 0066), and a
 * development tree's `db:migrate` against his journal. The zero-padded prefix makes the sort the apply order. A folder
 * with no file at all says nothing, so nothing is ahead of it. Shared with `scripts\release.ps1`'s own check (D-971).
 */
export function newerThanCode(applied: readonly string[], files: readonly string[]): string[] {
  const newest = [...files].sort().at(-1)
  return newest === undefined ? [] : applied.filter((version) => version > newest).sort()
}

export function planMigration({ applied, pending, unknown, deliberate }: MigrationInput): MigrationPlan {
  // First, and whatever `deliberate` says: no person's request makes old code safe on a newer schema.
  if (unknown.length > 0) return { action: 'ahead', pending, unknown }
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

  A start never upgrades an existing journal — only a deliberate command does. His journal
  is upgraded by a release, run from the development folder (hamrah-journal):

    powershell -ExecutionPolicy Bypass -File scripts\\release.ps1 <commit>

  It takes a full copy of the journal first, applies these, names the copy and starts the
  journal again. A development journal (pnpm dev, a scratch root): pnpm db:migrate, in its
  own checkout. Nothing has been written by this start.
`
}

/**
 * **The refusal for a journal ahead of this code** (DEPLOY-1, D-970): which versions, which journal, which code, and the
 * two ways forward — a release that has them, or the image taken before them put back. Nothing was written.
 */
export function aheadMessage({ unknown, dbFile, migrationsDir }: { unknown: readonly string[]; dbFile: string; migrationsDir: string }): string {
  const count = unknown.length
  const files = unknown.map((file) => `    ${file}`).join('\n')

  return `
  Refusing this journal: it is ahead of this code.

  ${String(count)} migration${count === 1 ? '' : 's'} recorded in it ${count === 1 ? 'is' : 'are'} newer than any in this checkout:
${files}

  journal  ${dbFile}
  code     ${migrationsDir}

  Old code on a newer schema can read and write it wrongly without a word, so it is not
  opened for use. Either release a commit that has ${count === 1 ? 'it' : 'them'}, from the development folder:

    powershell -ExecutionPolicy Bypass -File scripts\\release.ps1 <commit>

  or, to run this code, first put back the copy taken before ${count === 1 ? 'it was' : 'they were'} applied —
  backups\\pre-migration-${unknown[0]?.slice(0, 4) ?? '????'}-… beside the journal (scripts\\README.md, "Going back").
  Nothing has been written.
`
}
