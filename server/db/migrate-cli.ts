import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { assertPortFree, JOURNAL_SERVER_PORT, PortTaken } from '../http/listen.ts'
import { openDb } from './connection.ts'
import { migrate, MIGRATIONS_DIR } from './migrate.ts'
import { MigrationRefused } from './migrate-policy.ts'
import { BASIS_ZERO_MIGRATION, writeBasisZeroAudit } from './basis-zero.ts'
import { BACKUPS_ROOT, DATA_ROOT, DB_FILE } from './paths.ts'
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
 * and a journal left stopped with a migration half-way to applied is worse than one never touched — so a
 * session that adds a migration now ends with `pnpm verify` green and `dist/` rebuilt, and hands him the
 * three commands (`-Stop`, this, `-Start`) as the first thing in its final message. `CLAUDE.md` rules 18
 * and 19 carry it.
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
 */
export async function main(): Promise<void> {
  try {
    // `assertPortFree`, because `net.listen` reports EADDRINUSE as an *event*, not a throw — a
    // try/catch around it is a check that never fires, which is worse than no check at all.
    await assertPortFree(JOURNAL_SERVER_PORT)
  } catch (cause: unknown) {
    if (!(cause instanceof PortTaken)) throw cause

    console.error(`
  db:migrate — refusing: something is listening on ${String(JOURNAL_SERVER_PORT)}.

  That is almost certainly the journal server, and it has this database open. A migration while it
  runs can lose the exclusive lock the pre-migration image needs, and the server would go on serving
  the old schema until it restarted anyway.

  **This is the one time stopping it is correct** (CLAUDE.md rule 19):

    powershell -ExecutionPolicy Bypass -File scripts\\install-startup.ps1 -Stop
    pnpm db:migrate
    powershell -ExecutionPolicy Bypass -File scripts\\install-startup.ps1 -Start

  Then confirm the server and the connector are both listening again, and say the image's name.
`)
    process.exitCode = 1
    return
  }

  const db = openDb(DB_FILE)

  try {
    const applied = migrate(db, MIGRATIONS_DIR, {
      deliberate: true,
      beforeApply: (pending) => {
        fs.mkdirSync(BACKUPS_ROOT, { recursive: true })
        const image = imageBeforeMigrations({ db, dbFile: DB_FILE, backupsRoot: BACKUPS_ROOT, pending, now: new Date() })
        // The folder AND the file in it, so the rollback point is named down to what he would copy back (D-261b).
        console.log(`db:migrate — image before anything was applied: ${image}`)
        console.log(`db:migrate — the image's journal file: ${path.join(image, path.basename(DB_FILE))}`)
        // 0050 deletes rows (D-830): every one of them is written beside the image before it runs, and named here.
        if (pending.includes(BASIS_ZERO_MIGRATION)) console.log(`db:migrate — the rows 0050 deletes, kept: ${writeBasisZeroAudit(db, image)}`)
      },
    })

    console.log(`db:migrate — journal ${DATA_ROOT}`)

    if (applied.length === 0) {
      console.log('db:migrate — nothing was pending; the journal is already up to date')
      return
    }

    console.log(`db:migrate — applied ${String(applied.length)}: ${applied.join(', ')}`)
    console.log('db:migrate — now start the journal server and the connector again (install-startup.ps1 -Start), and confirm both are listening')
  } catch (cause: unknown) {
    // A refusal cannot reach here — this is the deliberate path — so if one does, the policy and this
    // caller disagree about what deliberate means, and that is worth saying rather than swallowing.
    if (cause instanceof MigrationRefused) {
      console.error(`\n  db:migrate was refused, which should be impossible:\n${cause.message}`)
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
