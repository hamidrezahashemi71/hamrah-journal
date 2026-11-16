import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

import { SIM_HEARTBEAT_DEADLINE_MS } from '../../shared/sim/engine.ts'
import { assertPortFree, JOURNAL_SERVER_PORT, PortTaken } from '../http/listen.ts'
import { DEFAULT_SIM_ROOT, SIM_JOURNAL_PORT, simLayout } from '../sim/launch-config.ts'
import { currentSimConfig } from '../sim/supervisor/settings.ts'
import { openDb } from './connection.ts'
import { realOf } from './e2e-root.ts'
import { migrate, MIGRATIONS_DIR } from './migrate.ts'
import { MigrationRefused } from './migrate-policy.ts'
import { ALERT_VOIDS_MIGRATION, countVoids, describeVoids } from './alert-voids-0072.ts'
import { BASIS_ZERO_MIGRATION, writeBasisZeroAudit } from './basis-zero.ts'
import { servedElsewhere } from './live-config.ts'
import { DATA_ROOT, dataPathsOf } from './paths.ts'
import { imageBeforeMigrations } from './pre-migration-image.ts'

/**
 * **`pnpm db:migrate` — the only thing that upgrades an existing journal.**
 *
 * Everything else refuses: a start at logon, a restart, `pnpm dev` after a pull, a crash-respawn if one
 * is ever added (`migrate-policy.ts`). This is the deliberate act those refusals point at, and the
 * reason it is a command rather than a flag or an environment variable is D-196's lesson — a variable
 * left set in a shell from a debugging session is not a decision anybody made, and `HAMRAH_MIGRATE=1`
 * in a profile would quietly restore exactly the behaviour being removed.
 *
 * It takes the same pre-migration image `main.ts` took, through the same function, so the rollback
 * point D-261 promises exists whichever path applied the migration — and it **prints the image's name**,
 * because a backup nobody can name is one nobody will find.
 *
 * ## The procedure this belongs to — and whose hands run it
 *
 * **The owner runs it, not a session** (D-309, 2026-10-08). Until then rule 19 had a session stop his two
 * services, run this, and start them again. A session can be suspended between any two of those steps,
 * and a journal left stopped with a migration half-way to applied is worse than one never touched. Since DEPLOY-1
 * (D-971) his journal runs from the live checkout, and `scripts\release.ps1 <commit>` — his one command — stops it, runs
 * this there (his journal, then `--journal sim`), and starts it again; a session's hand-over is that one line.
 * `CLAUDE.md` rules 18 and 19 carry it.
 *
 * ## And it refuses while the journal server is up
 *
 * On `data-integrity-reviewer`'s finding. That server has this database open:
 * `imageBeforeMigrations` needs `BEGIN EXCLUSIVE` to copy a consistent image, and `openDb` sets no
 * `busy_timeout`, so a live write loses that race as an immediate `SQLITE_BUSY` — which is not a
 * `MigrationRefused` and so would have surfaced as a raw stack trace. Worse in principle: the running
 * server would go on serving the old schema until someone restarted it anyway.
 *
 * "Stop the server before migrating" was a rule living only in a person's memory, which is the shape of
 * thing this whole change replaces with a refusal. **And this is the one place where stopping it is the
 * right answer**, so unlike every other message here, this one says to.
 *
 * ## The port is the one of the journal being migrated (UX-7 item 7, D-840)
 *
 * The simulator's journal (`<SIM root>/journal`, D-739) is served on its own port — 8790, or `sim.json`'s — and
 * migrating it while HIS journal runs on 8787 is exactly right, since that server never opens it. Checking 8787 for
 * every root refused the SIM journal for the wrong server, and the remedy it printed was to stop his.
 *
 * ## `--journal work|sim` — which journal, said as a word (DEPLOY-1, D-970)
 *
 * `--journal sim` is the simulator's journal (`<SIM root>/journal`), named without a variable a shell could keep; what
 * `scripts\release.ps1` runs from the live checkout after his own, so the SIM journal follows the live checkout's
 * migrations as his does. It never creates one (no `hamrah.db` there is refused: `pnpm sim` makes it), and it is refused
 * beside `HAMRAH_DATA_ROOT`, which would name a second journal. `work`, the default, is the checkout's own: `live.json`'s
 * in the live checkout, `data/` in a development tree, or `HAMRAH_DATA_ROOT`.
 */
export interface MigrationTarget {
  readonly instance: 'WORK' | 'SIM'
  readonly port: number
}

const samePath = (a: string, b: string): boolean => {
  const norm = (p: string): string => (process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p))
  return norm(a) === norm(b) || norm(realOf(a)) === norm(realOf(b))
}

/** Read only: `sim.json` is parsed when it is there and never written (a broken one is the engine's to refuse, not this). */
export function migrationTargetOf(env: NodeJS.ProcessEnv, dataRoot: string): MigrationTarget {
  const layout = simLayout(env.HAMRAH_SIM_ROOT?.trim() || DEFAULT_SIM_ROOT)
  if (!samePath(dataRoot, layout.journal)) return { instance: 'WORK', port: JOURNAL_SERVER_PORT }
  try {
    return { instance: 'SIM', port: currentSimConfig(layout).ports.journal }
  } catch {
    return { instance: 'SIM', port: SIM_JOURNAL_PORT }
  }
}

function refusal({ instance, port }: MigrationTarget, dataRoot: string, again: string): string {
  if (instance === 'SIM') {
    return `
  db:migrate — refusing: something is listening on ${String(port)}, the simulator journal's port.

  That is almost certainly the simulator, and it has this database (${dataRoot}) open. His own journal
  on ${String(JOURNAL_SERVER_PORT)} and the connector never open it: leave them running.

  End the simulator, then run this again:

    - started from his journal's window: close that window; the engine ends when the window has said
      nothing for ${String(SIM_HEARTBEAT_DEADLINE_MS / 1000)} seconds (D-751)
    - started with 'pnpm sim': press Ctrl+C there

    ${again}
`
  }
  return `
  db:migrate — refusing: something is listening on ${String(port)}.

  That is almost certainly the journal server, and it has this database open. A migration while it
  runs can lose the exclusive lock the pre-migration image needs, and the server would go on serving
  the old schema until it restarted anyway.

  His journal is upgraded by a release (CLAUDE.md rule 19), which stops it, takes the image, migrates
  and starts it again. From the development folder (hamrah-journal):

    powershell -ExecutionPolicy Bypass -File scripts\\release.ps1 <commit>

  A development journal (pnpm dev): stop that server, then run this again.
`
}

export interface MigrateCliDeps {
  readonly env: NodeJS.ProcessEnv
  /** The checkout's own journal (`paths.ts`' `DATA_ROOT`) — what `--journal work` names. */
  readonly dataRoot: string
  /** `assertPortFree` by default; a test hands one that binds nothing. */
  readonly portFree: (port: number) => Promise<void>
  /** The command line after the script; none means `--journal work`. */
  readonly argv?: readonly string[]
  /** The checkout this runs from — `servedElsewhere` asks whether its sibling `hamrah-live` serves the journal. */
  readonly checkoutRoot?: string
}

const CHECKOUT_ROOT = path.resolve(fileURLToPath(new URL('../..', import.meta.url)))

const RUNNING: MigrateCliDeps = { env: process.env, dataRoot: DATA_ROOT, portFree: (port) => assertPortFree(port), argv: process.argv.slice(2) }

/** Which journal the command line names, or the sentence refusing it. Reads whether a SIM journal exists; writes nothing. */
export function journalRootOf(argv: readonly string[], env: NodeJS.ProcessEnv, dataRoot: string): { readonly root: string } | { readonly refusal: string } {
  let journal: string | undefined
  try {
    journal = parseArgs({ args: [...argv], options: { journal: { type: 'string' } }, strict: true, allowPositionals: false }).values.journal
  } catch (cause: unknown) {
    return { refusal: `db:migrate takes only --journal work|sim: ${cause instanceof Error ? cause.message : String(cause)}` }
  }
  if (journal === undefined || journal === 'work') return { root: dataRoot }
  if (journal !== 'sim') return { refusal: `db:migrate --journal takes work or sim, not ${JSON.stringify(journal)}` }
  if ((env.HAMRAH_DATA_ROOT?.trim() ?? '') !== '') {
    return { refusal: 'db:migrate --journal sim names the simulator\'s journal, and HAMRAH_DATA_ROOT names another. Unset one of them.' }
  }
  const root = simLayout(env.HAMRAH_SIM_ROOT?.trim() || DEFAULT_SIM_ROOT).journal
  if (!fs.existsSync(dataPathsOf(root).dbFile)) {
    return { refusal: `db:migrate --journal sim: there is no simulator journal at ${root} — nothing to migrate (pnpm sim creates it).` }
  }
  return { root }
}

/** 0072's rows, each named before it runs (D-1008) — and how many it must then have voided. */
function sayVoids(db: ReturnType<typeof openDb>): { readonly count: number } {
  const said = describeVoids(db)
  for (const line of said.lines) console.log(`db:migrate — ${line}`)
  return { count: said.count }
}

export async function main(deps: MigrateCliDeps = RUNNING): Promise<void> {
  const chosen = journalRootOf(deps.argv ?? [], deps.env, deps.dataRoot)
  if ('refusal' in chosen) {
    console.error(`\n  ${chosen.refusal}\n`)
    process.exitCode = 1
    return
  }
  const dataRoot = chosen.root
  const served = servedElsewhere(deps.checkoutRoot ?? CHECKOUT_ROOT, dataRoot)
  if (served !== null) {
    console.error(served)
    process.exitCode = 1
    return
  }
  const target = migrationTargetOf(deps.env, dataRoot)
  const { dbFile, backupsRoot } = dataPathsOf(dataRoot)
  try {
    // `assertPortFree`, because `net.listen` reports EADDRINUSE as an *event*, not a throw — a
    // try/catch around it is a check that never fires, which is worse than no check at all.
    await deps.portFree(target.port)
  } catch (cause: unknown) {
    if (!(cause instanceof PortTaken)) throw cause
    console.error(refusal(target, dataRoot, ['pnpm db:migrate', ...(deps.argv ?? [])].join(' ')))
    process.exitCode = 1
    return
  }

  const db = openDb(dbFile)
  const voids: { said: number | null } = { said: null } // what 0072 said it would void, checked once it has (D-1008)

  try {
    const applied = migrate(db, MIGRATIONS_DIR, {
      deliberate: true,
      beforeApply: (pending) => {
        fs.mkdirSync(backupsRoot, { recursive: true })
        const image = imageBeforeMigrations({ db, dbFile, backupsRoot, pending, now: new Date() })
        // The folder AND the file in it, so the rollback point is named down to what he would copy back (D-261b).
        console.log(`db:migrate — image before anything was applied: ${image}`)
        console.log(`db:migrate — the image's journal file: ${path.join(image, path.basename(dbFile))}`)
        // 0050 deletes rows (D-830): every one of them is written beside the image before it runs, and named here.
        if (pending.includes(BASIS_ZERO_MIGRATION)) console.log(`db:migrate — the rows 0050 deletes, kept: ${writeBasisZeroAudit(db, image)}`)
        // 0072 voids rows (D-1008): each one is named here before it runs, and the count is checked after (his Q1).
        if (pending.includes(ALERT_VOIDS_MIGRATION)) voids.said = sayVoids(db).count
      },
    })
    if (voids.said !== null && countVoids(db) !== voids.said) {
      console.error(`\n  db:migrate — 0072 voided ${String(countVoids(db))} row(s), not the ${String(voids.said)} named above: restore the image above.\n`)
      process.exitCode = 1
      return
    }

    console.log(`db:migrate — journal ${dataRoot}`)

    if (applied.length === 0) {
      console.log('db:migrate — nothing was pending; the journal is already up to date')
      return
    }

    console.log(`db:migrate — applied ${String(applied.length)}: ${applied.join(', ')}`)
    console.log(target.instance === 'SIM'
      ? 'db:migrate — the simulator journal is up to date; start the simulator again from his journal\'s window'
      : 'db:migrate — the journal is up to date; start it again (a release does this itself, and prints both health answers)')
  } catch (cause: unknown) {
    // The one refusal a deliberate run meets: a journal ahead of this code (`ahead`, D-970) — no request makes that safe.
    if (cause instanceof MigrationRefused) {
      console.error(`\n  db:migrate was refused:\n${cause.message}`)
      process.exitCode = 1
      return
    }
    throw cause
  } finally {
    db.close()
  }
}

// Run only as the script, so a test can import this without migrating his journal.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main()
}
