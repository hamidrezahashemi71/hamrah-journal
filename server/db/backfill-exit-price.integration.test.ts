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
import { countExitFacts, fillExitFacts } from '../repository/card-exit.ts'
import { createCard, getCard, listAllCards } from '../repository/cards.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { listInstruments } from '../repository/instruments.ts'
import { DEALS } from '../test-support/deals-snapshot.ts'
import { makeAccount, makeResultCard, makeTradeCard } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { SNAPSHOT } from '../test-support/terminal-snapshot.ts'
import { runBackfill, type BackfillDeps } from './backfill-exit-price-cli.ts'
import { openDb } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **The one-time backfill, against a journal as it stood before 0024 was filled** (EXIT-PRICE part 1, D-463) — his
 * 2026-10-06 as the day sync wrote it, with no exit fact on any result, and a stand-in for MetaTrader answering that
 * day's history. Nothing here reads a connector or probes a port: the source and the "is the server down" question
 * are both passed in.
 *
 * **The owner's item 5 is the second case**: every balance figure the app serves and every trade's net and R are
 * serialised before the backfill and after it, and the two strings are the same string — while the exit columns it
 * was run to fill did change, so the equality is not that of a run that did nothing.
 *
 * Red-proofs, in one run against this file alone, four mutations together: the `IS NULL` guard and the ticket taken
 * out of the price UPDATE, with the plan's blank check; a card whose ticket is not in the history filled from the
 * first closing deal instead; the dry run opened read-write and left to go on and write. Six of the ten cases went
 * red — the dry run, "fills only blanks", the image, the second run, the older connector and the direct write. **The
 * byte-for-byte case stayed green under all four**, which is its point: a wrong exit price still moves no money.
 */

const DAY = '2026-10-06'
const LOGIN = 53_196_379
const NOW = new Date('2026-10-12T10:00:00+03:30')
const INITIAL = 1_000_000

const closing = (ticket: string, more: Partial<Deal> = {}): Deal => {
  const base = DEALS.deals.find((deal) => deal.ticket === 'DEAL:342001982')
  if (base === undefined) throw new Error('fixture')
  return { ...base, ticket, order: 900_000_000 + Number(ticket.slice(-3)), ...more }
}
/** His day, as a connector that sends reasons answers it: 342001982 was his target, 342133428 his stop. Two more closes. */
const HISTORY: DealsSnapshot = {
  ...DEALS,
  deals: [
    ...DEALS.deals.map((deal) => ({ ...deal, reason: deal.ticket === 'DEAL:342001982' ? 5 : deal.ticket === 'DEAL:342133428' ? 4 : 0 })),
    closing('DEAL:900000101', { price_scaled: 415_500, reason: 0 }),
    closing('DEAL:900000102', { price_scaled: 416_050, reason: 5 }),
  ],
}

let temp: TempDb
beforeEach(() => {
  temp = makeTempDb()
})
afterEach(() => {
  temp.cleanup()
})

/** His 10-06 as it was in the journal before 0024: two trades, the two results that settle them, and the awkward ones. */
function journal() {
  const account = createAccount(temp.db, makeAccount({ name: 'Alpari_Demo_2', mt5_account_number: LOGIN, opened_on: DAY, initial_balance_minor: INITIAL }))
  const other = createAccount(temp.db, makeAccount({ name: 'FeneCup', mt5_account_number: 96_938, opened_on: DAY }))
  let index = 0
  const at = { day: DAY, occurred_at: '2026-10-06T12:00:00+03:30', body: '' }
  const put = (card: Card): Card => createCard(temp.db, { ...card, ...at, sort_index: (index += 1) })

  const gold = put(makeTradeCard(account.id, { mt5_ticket: 'DEAL:341997839', entry_price_scaled: 414_674, stop_price_scaled: 414_149, target_price_scaled: 415_199, volume_lots_hundredths: 1, commission_minor: -7, swap_minor: 0 }))
  const big = put(makeTradeCard(account.id, { mt5_ticket: 'DEAL:342074340', entry_price_scaled: 417_353, stop_price_scaled: 416_073, target_price_scaled: null, volume_lots_hundredths: 15, commission_minor: -113, swap_minor: 0 }))
  const result = (accountId: string, more: Partial<Card>): Card => put(makeResultCard(accountId, more))
  return {
    account, other, gold, big,
    taken: result(account.id, { mt5_ticket: 'DEAL:342001982', profit_minor: 519, commission_minor: -7, swap_minor: 0, settles_card_id: gold.id }),
    stopped: result(account.id, { mt5_ticket: 'DEAL:342133428', loss_minor: 18_937, commission_minor: -112, swap_minor: 0, settles_card_id: big.id }),
    typed: result(account.id, { profit_minor: 4_200 }),
    unknown: result(account.id, { mt5_ticket: 'DEAL:777000001', loss_minor: 100 }),
    opening: result(account.id, { mt5_ticket: 'DEAL:342046468', profit_minor: 50 }),
    /** An older connector wrote its price and no reason — and the price differs from what MetaTrader answers today. */
    held: result(account.id, { mt5_ticket: 'DEAL:900000102', profit_minor: 10, exit_price_scaled: 416_000, exit_price_scale: 100 }),
    theirs: result(other.id, { mt5_ticket: 'DEAL:342001982', profit_minor: 519 }),
    deleted: (() => {
      const card = result(account.id, { mt5_ticket: 'DEAL:900000101', profit_minor: 999 })
      deleteCard(temp.db, card.id, '2026-10-07T09:00:00+03:30')
      return card
    })(),
  }
}

const terminalAt = (login: number): TerminalReading => ({ state: 'present', snapshot: { ...SNAPSHOT, account: { ...SNAPSHOT.account, number: login }, orders: [], positions: [] } })
const historyOf = (snapshot: DealsSnapshot): DealsReading => ({ state: 'present', snapshot })

function run(overrides: Partial<BackfillDeps> = {}) {
  const lines: string[] = []
  const deps: BackfillDeps = {
    dbFile: temp.dbFile, backupsRoot: temp.backupsRoot, now: () => NOW, dryRun: false,
    source: { read: () => Promise.resolve(terminalAt(LOGIN)), readHistory: () => Promise.resolve(historyOf(HISTORY)) },
    assertServerDown: () => Promise.resolve(),
    say: (line) => { lines.push(line) },
    ...overrides,
  }
  return runBackfill(deps).then((code) => ({ code, said: lines.join('\n') }))
}

const images = (): string[] => (fs.existsSync(temp.backupsRoot) ? fs.readdirSync(temp.backupsRoot) : [])
const exitOf = (id: string) => {
  const row = temp.db.prepare('SELECT exit_price_scaled, exit_price_scale, exit_reason FROM cards WHERE id = ?').get(id)
  return row as { exit_price_scaled: number | null; exit_price_scale: number | null; exit_reason: string | null }
}
const BLANK = { exit_price_scaled: null, exit_price_scale: null, exit_reason: null }

/** Every money figure the app serves for the account, and every trade's outcome — as one string. */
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
  it('lists every card it would fill, every card it cannot and why, and the ones with no ticket — and writes nothing', async () => {
    const cards = journal()
    const before = JSON.stringify(listAllCards(temp.db))
    // The journal server may be up: a dry run never asks, and opens the journal read-only.
    const { code, said } = await run({ dryRun: true, assertServerDown: () => Promise.reject(new PortTaken(8787)) })

    expect(code).toBe(0)
    expect(said).toContain('would fill — 4')
    expect(said).toContain('DEAL:342001982  net 5.19  ->  exit price 4152.00, reason TARGET')
    expect(said).toContain('DEAL:342133428  net -189.37  ->  exit price 4160.98, reason STOP')
    expect(said).toContain('DEAL:900000101  net 9.99  [deleted — restorable]  ->  exit price 4155.00, reason OTHER')
    // Its price is already there: only the reason is offered.
    expect(said).toContain('DEAL:900000102  net 0.10  ->  reason TARGET')
    expect(said).toContain('cannot fill — 3')
    expect(said).toContain('DEAL:777000001  net -1.00  —  MetaTrader\'s history for this login holds no deal with this ticket')
    expect(said).toContain('DEAL:342046468  net 0.50  —  its ticket names a deal that is not an exit (IN)')
    expect(said).toContain('DEAL:342001982  net 5.19  —  its account is bound to login 96938')
    expect(said).toContain('no ticket, left alone — 1')
    expect(said).toContain('(no ticket)  net 42.00')
    expect(said).toContain('dry run: nothing was written, and no image was taken')

    expect(JSON.stringify(listAllCards(temp.db))).toBe(before)
    expect(images()).toEqual([])
    expect(exitOf(cards.taken.id)).toEqual(BLANK)
  })
})

describe('the fill', () => {
  it('leaves the balance, the day’s P/L and every trade’s net and R byte for byte as they were', async () => {
    const cards = journal()
    const before = await moneyAndR(cards.account.id)
    // Not vacuous on either side: the figures are real ones, written out by hand…
    expect(JSON.parse(before)).toMatchObject({
      balance: 985_622, month_balance: 985_622, day_start: INITIAL, day_net: -14_378,
      outcomes: [
        ['DEAL:341997839', { state: 'closed', net_minor: 512, r_hundredths: 98 }],
        ['DEAL:342074340', { state: 'closed', net_minor: -19_050, r_hundredths: -99 }],
      ],
    })

    expect((await run()).code).toBe(0)

    // …and the backfill did write: the columns it was run to fill hold the deals' own prices.
    expect(exitOf(cards.taken.id)).toEqual({ exit_price_scaled: 415_200, exit_price_scale: 100, exit_reason: 'TARGET' })
    expect(exitOf(cards.stopped.id)).toEqual({ exit_price_scaled: 416_098, exit_price_scale: 100, exit_reason: 'STOP' })
    expect(await moneyAndR(cards.account.id)).toBe(before)
  })

  it('fills only blanks, from the deal the card’s own ticket names — and never replaces a value already there', async () => {
    const cards = journal()
    const untouched = JSON.stringify([cards.gold, cards.big, cards.typed, cards.unknown, cards.opening, cards.theirs].map((card) => getCard(temp.db, card.id)))
    const { code, said } = await run()
    expect(code).toBe(0)
    expect(said).toContain('filled 3 exit price(s) and 4 reason(s); nothing that was already there was changed')

    // He held 4160.00; MetaTrader answers 4160.50 today. His stays, and only the blank reason is filled.
    expect(exitOf(cards.held.id)).toEqual({ exit_price_scaled: 416_000, exit_price_scale: 100, exit_reason: 'TARGET' })
    // A deleted result is filled too, so restoring it brings back a whole card — and it stays deleted.
    expect(exitOf(cards.deleted.id)).toEqual({ exit_price_scaled: 415_500, exit_price_scale: 100, exit_reason: 'OTHER' })
    expect(getCard(temp.db, cards.deleted.id)).toBeNull()
    // Typed, not in the history, an opening deal's ticket, another login's: none of them is touched at all.
    expect(JSON.stringify([cards.gold, cards.big, cards.typed, cards.unknown, cards.opening, cards.theirs].map((card) => getCard(temp.db, card.id)))).toBe(untouched)
    // No other column of a filled card moved, but its `updated_at`.
    expect(getCard(temp.db, cards.taken.id)).toEqual({ ...cards.taken, exit_price_scaled: 415_200, exit_price_scale: 100, exit_reason: 'TARGET', updated_at: '2026-10-12T10:00:00+03:30' })
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('takes an image of the database first, names it, and the image is the journal as it was before', async () => {
    journal()
    const { said } = await run()
    const [folder, ...more] = images()
    expect(more).toEqual([])
    expect(folder).toBe('pre-backfill-exit-price-20261012T063000Z')
    const imageFile = path.join(temp.backupsRoot, String(folder), path.basename(temp.dbFile))
    expect(said).toContain(`the image's journal file: ${imageFile}`)

    const image = openDb(imageFile, { readonly: true })
    try {
      // Before the run one card held an exit fact — the price an older connector wrote. After it four do: that one,
      // his target, his stop and the deleted result.
      expect(countExitFacts(image)).toBe(1)
      expect(countExitFacts(temp.db)).toBe(4)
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
    expect(second.said).toContain('would fill — 0')
    expect(second.said).toContain('already complete — 4')
    expect(second.said).toContain('nothing to fill; nothing was written, and no image was taken')
    expect(JSON.stringify(listAllCards(temp.db))).toBe(after)
    expect(images()).toEqual(taken)
  })

  it('from a connector that sends no reason: fills the price, leaves the reason not read, and a later run fills it', async () => {
    const cards = journal()
    const older = { read: () => Promise.resolve(terminalAt(LOGIN)), readHistory: () => Promise.resolve(historyOf({ ...HISTORY, deals: HISTORY.deals.map((deal) => Object.fromEntries(Object.entries(deal).filter(([key]) => key !== 'reason')) as Deal) })) }
    const first = await run({ source: older })
    expect(first.said).toContain('DEAL:342133428  net -189.37  ->  exit price 4160.98')
    expect(first.said).toContain('DEAL:900000102  net 0.10  —  only its reason is blank, and this connector sends no reasons')
    expect(exitOf(cards.stopped.id)).toEqual({ exit_price_scaled: 416_098, exit_price_scale: 100, exit_reason: null })

    expect((await run({ now: () => new Date('2026-10-12T11:00:00+03:30') })).code).toBe(0)
    expect(exitOf(cards.stopped.id)).toEqual({ exit_price_scaled: 416_098, exit_price_scale: 100, exit_reason: 'STOP' })
  })
})

describe('what it refuses, writing nothing and taking no image', () => {
  const refused = async (overrides: Partial<BackfillDeps>, sentence: string): Promise<void> => {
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
    await refused({ source: { read: () => Promise.resolve({ state: 'absent', reason: 'connector' }), readHistory: () => Promise.resolve(historyOf(HISTORY)) } }, 'MetaTrader could not be read (absent)')
    await refused({ source: { read: () => Promise.resolve(terminalAt(11_111)), readHistory: () => Promise.resolve(historyOf(HISTORY)) } }, 'no journal account is bound to that login')
    await refused({ source: { read: () => Promise.resolve(terminalAt(LOGIN)), readHistory: () => Promise.resolve({ state: 'unreadable', detail: 'x' }) } }, 'history could not be read (unreadable)')
    await refused(
      { source: { read: () => Promise.resolve(terminalAt(LOGIN)), readHistory: () => Promise.resolve(historyOf({ ...HISTORY, account: { ...HISTORY.account, number: 96_938 } })) } },
      'MetaTrader changed login while it was being read (53196379, then 96938)',
    )
  })

  it('migration 0024 has not been applied — and says which command applies it', async () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-before-0024-'))
    const dbFile = path.join(temp.dataRoot, 'at-0023.db')
    try {
      const before = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < '0024').sort()
      for (const file of before) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
      const old = openDb(dbFile)
      migrateDeliberately(old, scratch)
      old.close()

      for (const dryRun of [true, false]) {
        const { code, said } = await run({ dbFile, dryRun })
        expect(code).toBe(1)
        expect(said).toContain('migration 0024 has not been applied to this journal. Run pnpm db:migrate first')
      }
      expect(images()).toEqual([])
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true })
    }
  })
})

describe('the write itself, whatever the caller sends', () => {
  it('replaces nothing that is there, and writes nothing to a card that does not hold the ticket', () => {
    const cards = journal()
    const sent = { price: { exit_price_scaled: 1, exit_price_scale: 1 }, reason: 'OTHER' as const }

    // A card that already holds a price: asked to replace it, the price stays and only the blank reason lands.
    expect(fillExitFacts(temp.db, [{ id: cards.held.id, ticket: 'DEAL:900000102', ...sent }], '2026-10-12T10:00:00+03:30')).toEqual({ prices: 0, reasons: 1 })
    expect(exitOf(cards.held.id)).toEqual({ exit_price_scaled: 416_000, exit_price_scale: 100, exit_reason: 'OTHER' })
    expect(fillExitFacts(temp.db, [{ id: cards.held.id, ticket: 'DEAL:900000102', price: null, reason: 'STOP' }], '2026-10-12T10:00:00+03:30')).toEqual({ prices: 0, reasons: 0 })
    expect(exitOf(cards.held.id).exit_reason).toBe('OTHER')

    // The right id with another deal's ticket: nothing.
    expect(fillExitFacts(temp.db, [{ id: cards.taken.id, ticket: 'DEAL:342133428', ...sent }], '2026-10-12T10:00:00+03:30')).toEqual({ prices: 0, reasons: 0 })
    expect(exitOf(cards.taken.id)).toEqual(BLANK)
  })
})
