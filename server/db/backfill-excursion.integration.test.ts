import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import type { Deal, DealsReading, DealsSnapshot } from '../../shared/schemas/deal.ts'
import type { TerminalReading } from '../../shared/schemas/terminal.ts'
import { definitionFor } from '../../shared/instrument-definition.ts'
import { tradeOutcome } from '../../shared/trade-outcome.ts'
import { createApp } from '../http/app.ts'
import { PortTaken } from '../http/listen.ts'
import { createAccount } from '../repository/accounts.ts'
import { countExcursions } from '../repository/card-excursion.ts'
import { createCard, getCard, listAllCards } from '../repository/cards.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { listInstruments } from '../repository/instruments.ts'
import type { BarsReading, BarsSource } from '../terminal/bars-source.ts'
import { DEALS } from '../test-support/deals-snapshot.ts'
import { makeAccount, makeResultCard, makeTradeCard } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { SNAPSHOT } from '../test-support/terminal-snapshot.ts'
import { runExcursionBackfill, type ExcursionBackfillDeps } from './backfill-excursion-cli.ts'
import { openDb } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **The one-time backfill, against a journal as it stood before 0026 was filled** (EXIT-PRICE part 2, D-478) — his
 * 2026-10-06 as the day sync wrote it, with no excursion on any trade, and stand-ins for MetaTrader answering that
 * day's history and its bars. Nothing here reads a connector or probes a port: both sources and the "is the server
 * down" question are passed in. The deals are his; **the bars are made up for the test**.
 *
 * **The owner's item 5 is the second case**: every balance figure the app serves and every trade's net and R are
 * serialised before the backfill and after it, and the two strings are the same string — while the four columns it
 * was run to fill did change, so the equality is not that of a run that did nothing.
 *
 * Red-proofs, each run against this file alone: the dry run left to go on and write (both dry-run cases went red);
 * the list widened to every account's trades (the dry run, "fills only blanks" and the image went red). **The
 * byte-for-byte case stayed green under both**, which is its point: a wrong reading still moves no money.
 *
 * A third mutation — `IS NULL` taken out of the fill's UPDATE — leaves this file green, and that is said rather than
 * hidden: here the list never offers a trade that already holds a reading, so the SQL's own guard is not reached. It
 * is the second of the two guards, and `migrate-trade-excursion.integration.test.ts` is where it is proven red.
 */

const DAY = '2026-10-06'
const LOGIN = 53_196_379
const NOW = new Date('2026-10-12T10:00:00+03:30')
const INITIAL = 1_000_000
const BLANK = { mfe_price_scaled: null, mae_price_scaled: null, avg_exit_price_scaled: null, excursion_timeframe: null }

const dealOf = (ticket: number, position_id: number, entry: Deal['entry'], price_scaled: number, broker_time_unix: number): Deal => ({
  ticket: `DEAL:${String(ticket)}`, order: ticket, position_id, symbol: 'XAUUSD', deal_type: entry === 'IN' ? 'BUY' : 'SELL', entry,
  price_scale: 100, price_scaled, volume_lots_hundredths: 2, commission_minor: 0, swap_minor: 0, profit_minor: 0, fee_minor: 0, broker_time_unix,
})
/** His day, and two positions each opened and closed within one minute — no bar lies between their fills. */
const HISTORY: DealsSnapshot = {
  ...DEALS,
  deals: [
    ...DEALS.deals,
    dealOf(900_000_201, 9_002, 'IN', 415_000, 1_791_290_000), dealOf(900_000_202, 9_002, 'OUT', 415_120, 1_791_290_020),
    dealOf(900_000_301, 9_003, 'IN', 416_000, 1_791_291_000), dealOf(900_000_302, 9_003, 'OUT', 415_940, 1_791_291_015),
  ],
}
/** As `excursion-pass.integration.test.ts` works them: the gold 0.01's window is 11:36 … 11:41, the 0.15's …020 … …140. */
const HIS_BARS = [
  { time: 1_791_286_560, high_scaled: 414_910, low_scaled: 414_520 },
  { time: 1_791_286_680, high_scaled: 415_260, low_scaled: 414_800 },
  { time: 1_791_298_020, high_scaled: 417_480, low_scaled: 417_100 },
  { time: 1_791_301_200, high_scaled: 416_900, low_scaled: 416_020 },
]
const GOLD_READ = { mfe_price_scaled: 415_260, mae_price_scaled: 414_520, avg_exit_price_scaled: 415_200, excursion_timeframe: 'M1' }
const BIG_READ = { mfe_price_scaled: 417_480, mae_price_scaled: 416_020, avg_exit_price_scaled: 416_098, excursion_timeframe: 'M1' }
/** What he already holds on one trade — and not what MetaTrader would answer today (4151.20 / 4150.00). */
const HELD = { mfe_price_scaled: 415_500, mae_price_scaled: 414_900, avg_exit_price_scaled: 415_120, excursion_timeframe: 'M1' } as const

const barsFrom = (list: typeof HIS_BARS, answer?: BarsReading): BarsSource & { asked: number } => {
  const source = {
    asked: 0,
    readBars: (symbol: string, from: number, to: number): Promise<BarsReading> => {
      source.asked += 1
      return Promise.resolve(answer ?? { state: 'present', snapshot: { symbol, timeframe: 'M1', price_scale: 100, bars: list.filter((bar) => bar.time >= from && bar.time <= to) } })
    },
  }
  return source
}

let temp: TempDb
beforeEach(() => {
  temp = makeTempDb()
})
afterEach(() => {
  temp.cleanup()
})

/** His 10-06 as it was in the journal before 0026: two closed trades with their results, and the awkward ones. */
function journal() {
  const account = createAccount(temp.db, makeAccount({ name: 'Alpari_Demo_2', mt5_account_number: LOGIN, opened_on: DAY, initial_balance_minor: INITIAL }))
  const other = createAccount(temp.db, makeAccount({ name: 'FeneCup', mt5_account_number: 96_938, opened_on: DAY }))
  let index = 0
  const at = { day: DAY, occurred_at: '2026-10-06T12:00:00+03:30', body: '' }
  const put = (card: Card): Card => createCard(temp.db, { ...card, ...at, sort_index: (index += 1) }, 'as-recorded')
  const trade = (accountId: string, more: Partial<Card>): Card => put(makeTradeCard(accountId, more))

  const gold = trade(account.id, { mt5_ticket: 'DEAL:341997839', entry_price_scaled: 414_674, stop_price_scaled: 414_149, target_price_scaled: 415_199, volume_lots_hundredths: 1, commission_minor: -7, swap_minor: 0 })
  const big = trade(account.id, { mt5_ticket: 'DEAL:342074340', entry_price_scaled: 417_353, stop_price_scaled: 416_073, target_price_scaled: null, volume_lots_hundredths: 15, commission_minor: -113, swap_minor: 0 })
  put(makeResultCard(account.id, { mt5_ticket: 'DEAL:342001982', profit_minor: 519, commission_minor: -7, swap_minor: 0, settles_card_id: gold.id }))
  put(makeResultCard(account.id, { mt5_ticket: 'DEAL:342133428', loss_minor: 18_937, commission_minor: -112, swap_minor: 0, settles_card_id: big.id }))
  return {
    account, other, gold, big,
    /** US30 `342046468`: opened, never closed. */
    open: trade(account.id, { mt5_ticket: 'DEAL:342046468', symbol: 'US30', entry_price_scaled: 515_509, stop_price_scaled: null, target_price_scaled: null, volume_lots_hundredths: 1 }),
    typed: trade(account.id, { body: 'Typed by hand.' }),
    unknown: trade(account.id, { mt5_ticket: 'DEAL:777000001' }),
    held: trade(account.id, { mt5_ticket: 'DEAL:900000201', entry_price_scaled: 415_000, stop_price_scaled: 414_500, target_price_scaled: null, ...HELD }),
    theirs: trade(other.id, { mt5_ticket: 'DEAL:342074340', entry_price_scaled: 417_353, stop_price_scaled: 416_073, target_price_scaled: null }),
    deleted: (() => {
      const card = trade(account.id, { mt5_ticket: 'DEAL:900000301', entry_price_scaled: 416_000, stop_price_scaled: 415_500, target_price_scaled: null })
      deleteCard(temp.db, card.id, '2026-10-07T09:00:00+03:30')
      return card
    })(),
  }
}

const terminalAt = (login: number): TerminalReading => ({ state: 'present', snapshot: { ...SNAPSHOT, account: { ...SNAPSHOT.account, number: login }, orders: [], positions: [] } })
const historyOf = (snapshot: DealsSnapshot): DealsReading => ({ state: 'present', snapshot })

function run(overrides: Partial<ExcursionBackfillDeps> = {}) {
  const lines: string[] = []
  const deps: ExcursionBackfillDeps = {
    dbFile: temp.dbFile, backupsRoot: temp.backupsRoot, now: () => NOW, dryRun: false,
    source: { read: () => Promise.resolve(terminalAt(LOGIN)), readHistory: () => Promise.resolve(historyOf(HISTORY)) },
    bars: barsFrom(HIS_BARS),
    assertServerDown: () => Promise.resolve(),
    say: (line) => { lines.push(line) },
    ...overrides,
  }
  return runExcursionBackfill(deps).then((code) => ({ code, said: lines.join('\n') }))
}

const images = (): string[] => (fs.existsSync(temp.backupsRoot) ? fs.readdirSync(temp.backupsRoot) : [])
const figuresOf = (id: string) => temp.db.prepare('SELECT mfe_price_scaled, mae_price_scaled, avg_exit_price_scaled, excursion_timeframe FROM cards WHERE id = ?').get(id)

/** Every money figure the app serves for the account, and every trade's outcome — as one string. Part 1's, unchanged. */
async function moneyAndR(accountId: string): Promise<string> {
  const app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, now: () => NOW })
  const month = (await (await app.request(`/api/accounts/${accountId}/months/2026-10`)).json()) as Record<string, unknown>
  const day = (await (await app.request(`/api/accounts/${accountId}/days/${DAY}`)).json()) as {
    cards: Card[]; settlements: Record<string, Card[]>; balances: unknown; balance_minor: number; day_net_minor: number; balance_at_day_start_minor: number
  }
  // The account's own definitions (0027): the R below is priced by them, as every screen prices it.
  const instruments = listInstruments(temp.db, accountId)
  const outcomes = day.cards
    .filter((card) => card.id in day.settlements)
    .map((card) => [card.mt5_ticket, tradeOutcome(card, day.settlements[card.id] ?? [], definitionFor(instruments, card.symbol) ?? undefined)])
  return JSON.stringify({
    month_balance: month.balance_minor, balances: day.balances, balance: day.balance_minor, day_net: day.day_net_minor,
    day_start: day.balance_at_day_start_minor, outcomes,
  })
}

describe('--dry-run', () => {
  it('lists every trade it would fill with its figures, every trade it cannot and why — and writes nothing', async () => {
    const cards = journal()
    const before = JSON.stringify(listAllCards(temp.db))
    // The journal server may be up: a dry run never asks, and opens the journal read-only.
    const { code, said } = await run({ dryRun: true, assertServerDown: () => Promise.reject(new PortTaken(8787)) })

    expect(code).toBe(0)
    // Five of this account hold no figures: not the one he typed (no ticket), the one already filled, or FeneCup's.
    expect(said).toContain('5 trade(s) of this account hold no figures yet')
    expect(said).toContain('would fill — 3')
    expect(said).toContain('DEAL:341997839  XAUUSD LONG  ->  most favourable 4152.60, most adverse 4145.20, average exit 4152.00 (M1)')
    expect(said).toContain('DEAL:342074340  XAUUSD LONG  ->  most favourable 4174.80, most adverse 4160.20, average exit 4160.98 (M1)')
    // Opened and closed in one minute: its two fills, and no bar asked for.
    expect(said).toContain('DEAL:900000301  XAUUSD LONG  [deleted — restorable]  ->  most favourable 4160.00, most adverse 4159.40, average exit 4159.40 (M1)')
    expect(said).toContain('cannot fill — 2')
    expect(said).toContain('DEAL:342046468  US30 LONG  —  its position is not fully closed')
    expect(said).toContain('DEAL:777000001  XAUUSD LONG  —  MetaTrader\'s history for this login holds no deal with this ticket')
    expect(said).not.toContain('DEAL:900000201')
    expect(said).toContain('dry run: nothing was written, and no image was taken')

    expect(JSON.stringify(listAllCards(temp.db))).toBe(before)
    expect(images()).toEqual([])
    expect(figuresOf(cards.gold.id)).toEqual(BLANK)
  })

  it('says so, trade by trade, when the bars cannot be had — an older connector, or a window read differently', async () => {
    journal()
    const older = await run({ dryRun: true, bars: barsFrom(HIS_BARS, { state: 'absent', reason: 'route' }) })
    expect(older.said).toContain('DEAL:341997839  XAUUSD LONG  —  the bars could not be asked for (this connector is from before /bars — restart the connector on the new build)')
    // The one-minute trade needs no bars, so it is still offered.
    expect(older.said).toContain('would fill — 1')

    const elsewhere: BarsReading = { state: 'present', snapshot: { symbol: 'XAUUSD', timeframe: 'M1', price_scale: 100, bars: [{ time: 1_791_273_960, high_scaled: 419_000, low_scaled: 410_000 }] } }
    const misread = await run({ dryRun: true, bars: barsFrom(HIS_BARS, elsewhere) })
    expect(misread.said).toContain('DEAL:342074340  XAUUSD LONG  —  MetaTrader answered with a bar from outside the minutes asked for, so the answer is not trusted')
    expect(misread.said).toContain('would fill — 1')
  })
})

describe('the fill', () => {
  it('leaves the balance, the day’s P/L and every trade’s net and R byte for byte as they were', async () => {
    const cards = journal()
    const before = await moneyAndR(cards.account.id)
    // Not vacuous on either side: the figures are real ones, written out by hand —
    // 10,000.00 + 5.19 − 189.37 − 0.07 − 1.13 = 9,814.62; the day's net is −185.38…
    expect(JSON.parse(before)).toMatchObject({
      balance: 981_462, month_balance: 981_462, day_start: INITIAL, day_net: -18_538,
      outcomes: [
        ['DEAL:341997839', { state: 'closed', net_minor: 512, r_hundredths: 98 }],
        ['DEAL:342074340', { state: 'closed', net_minor: -19_050, r_hundredths: -99 }],
      ],
    })

    expect((await run()).code).toBe(0)

    // …and the backfill did write: the columns it was run to fill hold the reading.
    expect(figuresOf(cards.gold.id)).toEqual(GOLD_READ)
    expect(figuresOf(cards.big.id)).toEqual(BIG_READ)
    expect(await moneyAndR(cards.account.id)).toBe(before)
  })

  it('fills only blanks, only this account’s trades — and never replaces a reading already there', async () => {
    const cards = journal()
    const untouched = JSON.stringify([cards.open, cards.typed, cards.unknown, cards.held, cards.theirs].map((card) => getCard(temp.db, card.id)))
    const { code, said } = await run()
    expect(code).toBe(0)
    expect(said).toContain('filled 3 trade(s); nothing that was already there was changed')

    // He held 4155.00 / 4149.00; MetaTrader would answer 4151.20 / 4150.00 today. His stays.
    expect(figuresOf(cards.held.id)).toEqual(HELD)
    // FeneCup's trade holds the same ticket as his big one, and MetaTrader is not logged into FeneCup: not read.
    expect(figuresOf(cards.theirs.id)).toEqual(BLANK)
    // A deleted trade is filled too, so restoring it brings back a whole card — and it stays deleted.
    expect(figuresOf(cards.deleted.id)).toEqual({ mfe_price_scaled: 416_000, mae_price_scaled: 415_940, avg_exit_price_scaled: 415_940, excursion_timeframe: 'M1' })
    expect(getCard(temp.db, cards.deleted.id)).toBeNull()
    // Still open, typed, not in the history, already filled, another login's: none of them is touched at all.
    expect(JSON.stringify([cards.open, cards.typed, cards.unknown, cards.held, cards.theirs].map((card) => getCard(temp.db, card.id)))).toBe(untouched)
    // No other column of a filled card moved, but its `updated_at`.
    expect(getCard(temp.db, cards.gold.id)).toEqual({ ...cards.gold, ...GOLD_READ, updated_at: '2026-10-12T10:00:00+03:30' })
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('takes an image of the database first, names it, and the image is the journal as it was before', async () => {
    journal()
    const { said } = await run()
    const [folder, ...more] = images()
    expect(more).toEqual([])
    expect(folder).toBe('pre-backfill-excursion-20261012T063000Z')
    const imageFile = path.join(temp.backupsRoot, String(folder), path.basename(temp.dbFile))
    expect(said).toContain(`the image's journal file: ${imageFile}`)

    const image = openDb(imageFile, { readonly: true })
    try {
      // Before the run one trade held a reading. After it four do: that one, his two, and the deleted trade.
      expect(countExcursions(image)).toBe(1)
      expect(countExcursions(temp.db)).toBe(4)
      expect(image.prepare('SELECT COUNT(*) AS cards FROM cards').get()).toEqual(temp.db.prepare('SELECT COUNT(*) AS cards FROM cards').get())
    } finally {
      image.close()
    }
  })

  it('is idempotent: a second run finds nothing to fill, writes nothing and takes no second image', async () => {
    journal()
    expect((await run()).code).toBe(0)
    const after = JSON.stringify(listAllCards(temp.db))
    const taken = images()

    const second = await run({ now: () => new Date('2026-10-12T11:00:00+03:30') })
    expect(second.code).toBe(0)
    expect(second.said).toContain('2 trade(s) of this account hold no figures yet')
    expect(second.said).toContain('would fill — 0')
    expect(second.said).toContain('nothing to fill; nothing was written, and no image was taken')
    expect(JSON.stringify(listAllCards(temp.db))).toBe(after)
    expect(images()).toEqual(taken)
  })
})

describe('what it refuses, writing nothing and taking no image', () => {
  const refused = async (overrides: Partial<ExcursionBackfillDeps>, sentence: string): Promise<void> => {
    const before = JSON.stringify(listAllCards(temp.db))
    const { code, said } = await run(overrides)
    expect(code).toBe(1)
    expect(said).toContain('refusing')
    expect(said).toContain(sentence)
    expect(JSON.stringify(listAllCards(temp.db))).toBe(before)
    expect(images()).toEqual([])
  }

  it('the journal server is up — the image needs the database closed', async () => {
    journal()
    await refused({ assertServerDown: () => Promise.reject(new PortTaken(8787)) }, 'something is listening on 8787')
  })

  it('MetaTrader cannot be read, or is logged into an account the journal does not know, or changes login mid-read', async () => {
    journal()
    const history = () => Promise.resolve(historyOf(HISTORY))
    await refused({ source: { read: () => Promise.resolve({ state: 'absent', reason: 'connector' }), readHistory: history } }, 'MetaTrader could not be read (absent)')
    await refused({ source: { read: () => Promise.resolve(terminalAt(11_111)), readHistory: history } }, 'no journal account is bound to that login')
    await refused({ source: { read: () => Promise.resolve(terminalAt(LOGIN)), readHistory: () => Promise.resolve({ state: 'unreadable', detail: 'x' }) } }, 'history could not be read (unreadable)')
    await refused(
      { source: { read: () => Promise.resolve(terminalAt(LOGIN)), readHistory: () => Promise.resolve(historyOf({ ...HISTORY, account: { ...HISTORY.account, number: 96_938 } })) } },
      'MetaTrader changed login while it was being read (53196379, then 96938)',
    )
  })

  it('migration 0026 has not been applied — and says which command applies it', async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-before-0026-'))
    const dbFile = path.join(temp.dataRoot, 'at-0025.db')
    try {
      const before = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < '0026').sort()
      for (const file of before) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
      const old = openDb(dbFile)
      migrateDeliberately(old, scratch)
      old.close()

      for (const dryRun of [true, false]) {
        const { code, said } = await run({ dbFile, dryRun })
        expect(code).toBe(1)
        expect(said).toContain('migration 0026 has not been applied to this journal. Run pnpm db:migrate first')
      }
      expect(images()).toEqual([])
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true })
    }
  })
})
