import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { kindFilledFrom } from '../../shared/card-kinds/index.ts'
import { netMinor, formatMinor } from '../../shared/money.ts'
import { formatScaled } from '../../shared/price.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import { planExitBackfill, type CannotFill, type ExitBackfillPlan, type ExitFill } from '../domain/exit-backfill.ts'
import { historyWindowFor } from '../http/deal-windows.ts'
import { assertPortFree, JOURNAL_SERVER_PORT, PortTaken } from '../http/listen.ts'
import { accountBoundTo, listAccounts } from '../repository/accounts.ts'
import { fillExitFacts, hasExitColumns, journalShape } from '../repository/card-exit.ts'
import { listAllCards } from '../repository/cards.ts'
import { createTerminalSource, DEFAULT_CONNECTOR_URL, type TerminalSource } from '../terminal/connector.ts'
import { openDb } from './connection.ts'
import { BACKUPS_ROOT, DB_FILE } from './paths.ts'
import { imageBeforeMigrations } from './pre-migration-image.ts'

/**
 * **`pnpm backfill:exit-price [--dry-run]` — the one-time fill of the exit price and reason on the `#result` cards
 * that were in the journal before migration 0024** (EXIT-PRICE part 1, D-463; D-383's blank-only backfill).
 *
 * **The owner runs it, never a session** — it reads his MetaTrader and writes his journal. After it has run once the
 * day sync and the automatic recording fill every new result as they create it, so this script, its test and its
 * `package.json` line are to be deleted in a follow-up (D-265's precedent for a one-off).
 *
 * ## What it does, in order
 *
 * 1. Reads which login MetaTrader is logged into, and that login's deals since the journal account bound to it opened.
 * 2. Plans (`planExitBackfill`): every result carrying a `DEAL:` ticket with a blank price or a blank reason, matched
 *    to its deal **by that ticket only**. Prints every card it would fill, every card it cannot and why, and every
 *    result with no ticket, which it leaves alone.
 * 3. `--dry-run` stops there. It opens the journal read-only and is safe beside the running journal server.
 * 4. Otherwise it takes an image of the database first — the same checkpoint, lock, copy and read-back a migration's
 *    image is (D-261b) — prints where it is, and then writes, blank-only, in one transaction.
 *
 * ## It refuses while the journal server is up, as `db:migrate` does and for its reason
 *
 * The image needs `BEGIN EXCLUSIVE`, and the running server has this database open. It needs the **connector** up
 * and the **server** down, which is why the procedure stops the server alone (`install-startup.ps1 -Server -Stop`
 * is not what a session may run — rule 18 — it is what he runs).
 *
 * Results of an account bound to another login are listed as such: log MetaTrader into that account and run it again.
 */
export interface BackfillDeps {
  readonly dbFile: string
  readonly backupsRoot: string
  readonly source: Pick<TerminalSource, 'read' | 'readHistory'>
  readonly now: () => Date
  readonly dryRun: boolean
  /** Rejects with `PortTaken` when the journal server is listening. A test passes its own; nothing probes 8787 there. */
  readonly assertServerDown: () => Promise<void>
  readonly say: (line: string) => void
}

const WHY: Record<CannotFill['reason'], (why: CannotFill) => string> = {
  'other-login': (why) => `its account is ${why.reason === 'other-login' && why.login !== null ? `bound to login ${String(why.login)}` : 'bound to no login'} — log MetaTrader into it and run this again`,
  'not-in-history': () => 'MetaTrader\'s history for this login holds no deal with this ticket',
  'not-a-closing-deal': (why) => `its ticket names a deal that is not an exit (${why.reason === 'not-a-closing-deal' ? why.entry : ''})`,
  'reason-not-sent': () => 'only its reason is blank, and this connector sends no reasons — restart the connector on the new build',
}

const cardLine = (card: Card): string =>
  `${card.day}  ${card.mt5_ticket ?? '(no ticket)'}  net ${formatMinor(netMinor(card))}${card.deleted_at === null ? '' : '  [deleted — restorable]'}`

const fillLine = ({ card, price, reason }: ExitFill): string =>
  `${cardLine(card)}  ->  ${[
    price === null ? null : `exit price ${formatScaled(price.exit_price_scaled, price.exit_price_scale)}`,
    reason === null ? null : `reason ${reason}`,
  ].filter((part) => part !== null).join(', ')}`

function sayPlan(plan: ExitBackfillPlan, say: (line: string) => void): void {
  say(`\n  would fill — ${String(plan.fill.length)}`)
  for (const one of plan.fill) say(`    ${fillLine(one)}`)
  say(`\n  cannot fill — ${String(plan.cannot.length)}`)
  for (const { card, why } of plan.cannot) say(`    ${cardLine(card)}  —  ${WHY[why.reason](why)}`)
  say(`\n  no ticket, left alone — ${String(plan.noTicket.length)}`)
  for (const card of plan.noTicket) say(`    ${cardLine(card)}`)
  say(`\n  already complete — ${String(plan.complete)}`)
}

/** 0 when it did what was asked (a dry run, a fill, or nothing to fill); 1 when it refused. Never throws a refusal. */
export async function runBackfill(deps: BackfillDeps): Promise<0 | 1> {
  const { say, dryRun } = deps
  const refuse = (sentence: string): 1 => {
    say(`\n  backfill:exit-price — refusing: ${sentence}\n`)
    return 1
  }

  if (!dryRun) {
    try {
      await deps.assertServerDown()
    } catch (cause: unknown) {
      if (!(cause instanceof PortTaken)) throw cause
      return refuse(`something is listening on ${String(cause.port)} — the journal server has this database open, and the image taken before the write needs it closed. Stop the journal server alone (the connector must stay up), run this, and start it again. --dry-run is safe beside it.`)
    }
  }

  const db = openDb(deps.dbFile, { readonly: dryRun })
  try {
    if (!hasExitColumns(db)) return refuse('migration 0024 has not been applied to this journal. Run pnpm db:migrate first (CLAUDE.md rule 19).')

    const terminal = await deps.source.read()
    if (terminal.state !== 'present') return refuse(`MetaTrader could not be read (${terminal.state}). The connector and the terminal must both be running.`)
    const login = terminal.snapshot.account.number
    const account = accountBoundTo(db, login)
    if (account === null) return refuse(`MetaTrader is logged into ${String(login)}, and no journal account is bound to that login.`)

    const window = historyWindowFor(account.opened_on, deps.now())
    const history = await deps.source.readHistory(window.from, window.to)
    if (history.state !== 'present') return refuse(`MetaTrader's history could not be read (${history.state}).`)
    if (history.snapshot.account.number !== login) return refuse(`MetaTrader changed login while it was being read (${String(login)}, then ${String(history.snapshot.account.number)}).`)

    const resultKind = kindFilledFrom('DEAL', 'closing')
    if (resultKind === null) throw new Error('no kind is filled from a closing deal')
    const plan = planExitBackfill({ cards: listAllCards(db), accounts: listAccounts(db), resultKind: resultKind.id, login, deals: history.snapshot.deals })

    say(`backfill:exit-price — journal ${deps.dbFile}`)
    say(`backfill:exit-price — MetaTrader login ${String(login)} (${account.name}), ${String(history.snapshot.deals.length)} deals read since ${account.opened_on}`)
    sayPlan(plan, say)

    if (dryRun) {
      say('\nbackfill:exit-price — dry run: nothing was written, and no image was taken')
      return 0
    }
    if (plan.fill.length === 0) {
      say('\nbackfill:exit-price — nothing to fill; nothing was written, and no image was taken')
      return 0
    }

    const before = journalShape(db)
    fs.mkdirSync(deps.backupsRoot, { recursive: true })
    const image = imageBeforeMigrations({
      db, dbFile: deps.dbFile, backupsRoot: deps.backupsRoot, pending: [], now: deps.now(), label: 'pre-backfill-exit-price',
      // The copy is a database, it is whole, and it is the one from before: the same cards, images and exit facts.
      verify: (imageFile) => {
        const copy = openDb(imageFile, { readonly: true })
        try {
          const held = journalShape(copy)
          if (held !== before) throw new Error(`the image holds ${held} and the journal held ${before}`)
        } finally {
          copy.close()
        }
      },
    })
    say(`\nbackfill:exit-price — image before anything was written: ${image}`)
    say(`backfill:exit-price — the image's journal file: ${path.join(image, path.basename(deps.dbFile))}`)

    const filled = fillExitFacts(db, plan.fill.map(({ card, price, reason }) => ({ id: card.id, ticket: card.mt5_ticket ?? '', price, reason })), nowIsoWithOffset(deps.now()))
    say(`backfill:exit-price — filled ${String(filled.prices)} exit price(s) and ${String(filled.reasons)} reason(s); nothing that was already there was changed`)
    say('backfill:exit-price — now start the journal server again')
    return 0
  } finally {
    db.close()
  }
}

export async function main(argv: readonly string[] = process.argv.slice(2)): Promise<void> {
  process.exitCode = await runBackfill({
    dbFile: DB_FILE,
    backupsRoot: BACKUPS_ROOT,
    source: createTerminalSource(DEFAULT_CONNECTOR_URL),
    now: () => new Date(),
    dryRun: argv.includes('--dry-run'),
    assertServerDown: () => assertPortFree(JOURNAL_SERVER_PORT),
    say: (line) => { console.log(line) },
  })
}

// Run only as the script, so a test can import this without reading his MetaTrader or opening his journal.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main()
}
