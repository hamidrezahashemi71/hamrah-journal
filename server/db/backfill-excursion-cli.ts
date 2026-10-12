import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { formatScaled } from '../../shared/price.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { ExcursionFacts } from '../../shared/schemas/excursion-facts.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import { historyWindowFor } from '../http/deal-windows.ts'
import { assertPortFree, JOURNAL_SERVER_PORT, PortTaken } from '../http/listen.ts'
import { accountBoundTo } from '../repository/accounts.ts'
import { countExcursions, fillExcursions, hasExcursionColumns, listTradesWithoutExcursion } from '../repository/card-excursion.ts'
import { journalShape } from '../repository/card-exit.ts'
import { listInstruments } from '../repository/instruments.ts'
import { createBarsSource, type BarsSource } from '../terminal/bars-source.ts'
import { createTerminalSource, DEFAULT_CONNECTOR_URL, type TerminalSource } from '../terminal/connector.ts'
import { readExcursions, type ExcursionOutcome, type ExcursionSkip } from '../terminal/excursion-read.ts'
import type { Db } from './connection.ts'
import { openDb } from './connection.ts'
import { BACKUPS_ROOT, DB_FILE } from './paths.ts'
import { imageBeforeMigrations } from './pre-migration-image.ts'

/**
 * **`pnpm backfill:excursion [--dry-run]` — the one-time read of MFE, MAE and the average exit for the `#trade` cards
 * that were closed before migration 0026** (EXIT-PRICE part 2, D-478; part 1's backfill, one card along).
 *
 * **The owner runs it, never a session** — it reads his MetaTrader and writes his journal. After it has run, the day
 * sync and the automatic recording fill every trade at its last exit, so this script, its test and its `package.json`
 * line are to be deleted in a follow-up (D-463's precedent).
 *
 * ## What it does, in order
 *
 * 1. Reads which login MetaTrader is logged into, and that login's deals since the journal account bound to it opened.
 * 2. For every `#trade` of **that account** that MetaTrader reported and that holds no figures yet — deleted ones too —
 *    finds its position by its opening deal's ticket, and, if the position is fully closed, asks for the M1 bars of the
 *    whole minutes between its entry and its last exit (`readExcursions`, the same reading the sync makes).
 * 3. Prints every trade it would fill, with the figures, and every trade it cannot and why.
 * 4. `--dry-run` stops there. It opens the journal read-only and is safe beside the running journal server.
 * 5. Otherwise it takes an image of the database first — a migration's own checkpoint, lock, copy and read-back
 *    (D-261b) — prints where it is, and then writes, blank-only, in one transaction.
 *
 * **The dry run is also the first real read of bars off his terminal.** How MetaTrader reads the window's bounds has
 * not been measured by a session (rule 18); if it reads them differently than assumed, the answer holds bars from
 * outside the minutes asked for and every such trade is listed as refused, with nothing written.
 *
 * It refuses while the journal server is up, as `db:migrate` does and for its reason: the image needs the database
 * closed. It needs the **connector** up — on the build that knows `/bars` — and the **server** down.
 */
export interface ExcursionBackfillDeps {
  readonly dbFile: string
  readonly backupsRoot: string
  readonly source: Pick<TerminalSource, 'read' | 'readHistory'>
  readonly bars: BarsSource
  readonly now: () => Date
  readonly dryRun: boolean
  /** Rejects with `PortTaken` when the journal server is listening. A test passes its own; nothing probes 8787 there. */
  readonly assertServerDown: () => Promise<void>
  readonly say: (line: string) => void
}

const NAME = 'backfill:excursion'

const WHY: Record<ExcursionSkip, string> = {
  'no-opening-deal': 'MetaTrader\'s history for this login holds no deal with this ticket',
  'still-open': 'its position is not fully closed',
  'unsupported-deal': 'its position holds a reversal deal, which this reading does not take apart',
  'scale-differs': 'a deal or the bars are not in the scale the journal holds this symbol in',
  'no-bars': 'MetaTrader returned no M1 bars for the minutes between its entry and its exit — the broker may no longer keep them',
  'bar-outside-window': 'MetaTrader answered with a bar from outside the minutes asked for, so the answer is not trusted — tell the session: the window\'s bounds are being read differently than assumed',
  'not-a-position': 'the card holds no direction or symbol',
  'unknown-symbol': 'the journal holds no instrument for its symbol',
  'bars-absent': 'the bars could not be asked for',
  'bars-unreadable': 'the connector answered, and not with bars',
  'reading-failed': 'the reading failed',
}

const ABSENT: Record<string, string> = {
  route: 'this connector is from before /bars — restart the connector on the new build',
  terminal: 'MetaTrader is not running',
  connector: 'the connector did not answer',
}

const cardLine = (card: Card): string =>
  `${card.day}  ${card.mt5_ticket ?? '(no ticket)'}  ${card.symbol ?? ''} ${card.direction ?? ''}${card.deleted_at === null ? '' : '  [deleted — restorable]'}`

function factsLine(facts: ExcursionFacts, scale: number): string {
  const price = (scaled: number): string => formatScaled(scaled, scale)
  return `most favourable ${price(facts.mfe_price_scaled)}, most adverse ${price(facts.mae_price_scaled)}, average exit ${price(facts.avg_exit_price_scaled)} (${facts.excursion_timeframe})`
}

function whyLine(outcome: Extract<ExcursionOutcome, { facts: null }>): string {
  const more = outcome.reason === 'bars-absent' ? ABSENT[outcome.detail ?? ''] : outcome.detail
  return more == null ? WHY[outcome.reason] : `${WHY[outcome.reason]} (${more})`
}

function sayPlan(db: Db, accountId: string, outcomes: readonly ExcursionOutcome[], say: (line: string) => void): void {
  const scales = new Map(listInstruments(db, accountId).map((instrument) => [instrument.symbol, instrument.price_scale]))
  const fill = outcomes.filter((outcome) => outcome.facts !== null)
  const cannot = outcomes.filter((outcome) => outcome.facts === null)
  say(`\n  would fill — ${String(fill.length)}`)
  for (const { card, facts } of fill) say(`    ${cardLine(card)}  ->  ${factsLine(facts, scales.get(card.symbol ?? '') ?? 1)}`)
  say(`\n  cannot fill — ${String(cannot.length)}`)
  for (const outcome of cannot) say(`    ${cardLine(outcome.card)}  —  ${whyLine(outcome)}`)
}

/** What a copy of the journal must hold to be the journal as it was: part 1's line, and the excursions among the cards. */
const shapeOf = (db: Db): string => `${journalShape(db)}, ${String(countExcursions(db))} with an excursion`

/** 0 when it did what was asked (a dry run, a fill, or nothing to fill); 1 when it refused. Never throws a refusal. */
export async function runExcursionBackfill(deps: ExcursionBackfillDeps): Promise<0 | 1> {
  const { say, dryRun } = deps
  const refuse = (sentence: string): 1 => {
    say(`\n  ${NAME} — refusing: ${sentence}\n`)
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
    if (!hasExcursionColumns(db)) return refuse('migration 0026 has not been applied to this journal. Run pnpm db:migrate first (CLAUDE.md rule 19).')

    const terminal = await deps.source.read()
    if (terminal.state !== 'present') return refuse(`MetaTrader could not be read (${terminal.state}). The connector and the terminal must both be running.`)
    const login = terminal.snapshot.account.number
    const account = accountBoundTo(db, login)
    if (account === null) return refuse(`MetaTrader is logged into ${String(login)}, and no journal account is bound to that login.`)

    const window = historyWindowFor(account.opened_on, deps.now())
    const history = await deps.source.readHistory(window.from, window.to)
    if (history.state !== 'present') return refuse(`MetaTrader's history could not be read (${history.state}).`)
    if (history.snapshot.account.number !== login) return refuse(`MetaTrader changed login while it was being read (${String(login)}, then ${String(history.snapshot.account.number)}).`)

    const trades = listTradesWithoutExcursion(db, account.id)
    const outcomes = await readExcursions(deps.bars, { trades, deals: history.snapshot.deals, instruments: listInstruments(db, account.id) })

    say(`${NAME} — journal ${deps.dbFile}`)
    say(`${NAME} — MetaTrader login ${String(login)} (${account.name}), ${String(history.snapshot.deals.length)} deals read since ${account.opened_on}; ${String(trades.length)} trade(s) of this account hold no figures yet`)
    sayPlan(db, account.id, outcomes, say)

    const fills = outcomes.flatMap((outcome) => (outcome.facts === null || outcome.card.mt5_ticket === null ? [] : [{ id: outcome.card.id, ticket: outcome.card.mt5_ticket, facts: outcome.facts }]))
    if (dryRun) {
      say(`\n${NAME} — dry run: nothing was written, and no image was taken`)
      return 0
    }
    if (fills.length === 0) {
      say(`\n${NAME} — nothing to fill; nothing was written, and no image was taken`)
      return 0
    }

    const before = shapeOf(db)
    fs.mkdirSync(deps.backupsRoot, { recursive: true })
    const image = imageBeforeMigrations({
      db, dbFile: deps.dbFile, backupsRoot: deps.backupsRoot, pending: [], now: deps.now(), label: 'pre-backfill-excursion',
      // The copy is a database, it is whole, and it is the one from before: the same cards, images and figures.
      verify: (imageFile) => {
        const copy = openDb(imageFile, { readonly: true })
        try {
          const held = shapeOf(copy)
          if (held !== before) throw new Error(`the image holds ${held} and the journal held ${before}`)
        } finally {
          copy.close()
        }
      },
    })
    say(`\n${NAME} — image before anything was written: ${image}`)
    say(`${NAME} — the image's journal file: ${path.join(image, path.basename(deps.dbFile))}`)

    const filled = fillExcursions(db, fills, nowIsoWithOffset(deps.now()))
    say(`${NAME} — filled ${String(filled)} trade(s); nothing that was already there was changed`)
    say(`${NAME} — now start the journal server again`)
    return 0
  } finally {
    db.close()
  }
}

export async function main(argv: readonly string[] = process.argv.slice(2)): Promise<void> {
  process.exitCode = await runExcursionBackfill({
    dbFile: DB_FILE,
    backupsRoot: BACKUPS_ROOT,
    source: createTerminalSource(DEFAULT_CONNECTOR_URL),
    bars: createBarsSource(DEFAULT_CONNECTOR_URL),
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
