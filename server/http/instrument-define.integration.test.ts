import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { DealsSnapshot } from '../../shared/schemas/deal.ts'
import type { BrokerSpec } from '../../shared/schemas/instrument-spec.ts'
import type { Instrument } from '../../shared/schemas/instrument.ts'
import { createAccount } from '../repository/accounts.ts'
import { getInstrument, listInstruments } from '../repository/instruments.ts'
import { SYNTHETIC_THREE_DECIMAL_DEALS, SYNTHETIC_THREE_DECIMAL_LOGIN } from '../test-support/deals-snapshot.ts'
import { fakeConnector, type FakeAnswer, type FakeConnector } from '../test-support/fake-connector.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { NO_EVIDENCE, NO_FRAME, withoutColumns } from '../test-support/instrument-row.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'
import type { DefinitionAnswer } from './instrument-define.ts'
import { mountTerminal } from './terminal.ts'

/**
 * **`/api/terminal/definitions/:symbol`** (INSTR-1, D-481 …) — an account's own definition of a symbol, read from its
 * terminal, shown, and written ONCE. Through the real app and real `fetch`, against a stand-in connector that
 * answers `/symbol` and `/deals` separately and records what it was asked.
 *
 * **Every broker figure here is SYNTHETIC.** The journal is shaped like the second broker he met on 2026-10-12 — an
 * account linked to login 96938, on a server quoting XAUUSD to three decimals — and nothing else about it is his: the
 * server's name, the multipliers, the volumes and the deal are made up, and chosen to be checkable by hand
 * (`SYNTHETIC_THREE_DECIMAL_DEALS`: 4710 points × 2 × 10000 ÷ (1000 × 100) = 942). The account starts with NO
 * definition (`makeTempDb('none')`), as a real journal's new account does.
 *
 * Red-proofs: pending the main session (this file's author may not edit `instrument-define.ts`). There: take the
 * account from `c.req.query('account')` instead of `accountBoundTo` (the "never sent" case writes to the wrong
 * account); drop the `reading.spec.symbol !== symbol` check (the echo case writes); drop
 * `history.snapshot.account.number !== spec.account_login` (another login's deal proves the figure); drop the
 * `deal.price_scale === spec.price_scale` filter; read the history when the derivations agree (`asked` gains
 * `deals`); drop the `judged.standing !== null` 409 and let `defineInstrument` alone answer (still 409 — that pair is
 * two guards on purpose); in `define-instrument.ts`, drop the `standing !== null` read (the second POST throws on the key).
 */

const LOGIN = SYNTHETIC_THREE_DECIMAL_LOGIN
const AT = new Date('2026-10-12T10:00:00+03:30')
const STAMP = '2026-10-12T10:00:00+03:30'

/** The terminal agreeing with itself: both derivations 10000. Synthetic. */
const SPEC: BrokerSpec = {
  symbol: 'XAUUSD', price_scale: 1000, value_per_unit_minor: 10_000, contract_value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1, max_lot: 10_000,
  currency_profit: 'USD', account_currency: 'USD', account_login: LOGIN, server: 'FeneFX-Server', tick_value_symmetric: true,
}
/** The terminal contradicting itself as Alpari's does (D-259), at this broker's scale: tick 1000, contract 10000. Synthetic. */
const TORN: BrokerSpec = { ...SPEC, value_per_unit_minor: 1000 }
const FIGURES = { price_scale: 1000, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 }
/** `SYNTHETIC_THREE_DECIMAL_DEALS`' one closed position, as the fill it is. */
const FILL = { login: LOGIN, ticket: 'POSITION:12497401', open_price_scaled: 4_187_692, close_price_scaled: 4_192_402, volume_lots_hundredths: 2, profit_minor: 942 }

let temp: TempDb
let connector: FakeConnector | null = null
let fenefx: { id: string; name: string }

beforeEach(() => {
  temp = makeTempDb('none')
  const account = createAccount(temp.db, makeAccount({ name: 'FeneFX', broker: 'FeneFX', mt5_account_number: LOGIN, opened_on: '2026-10-06' }))
  fenefx = { id: account.id, name: account.name }
})
afterEach(async () => {
  temp.cleanup()
  await connector?.close()
  connector = null
})

const present = (body: unknown): FakeAnswer => ({ status: 200, body })

async function journal(spec: (name: string) => FakeAnswer, deals?: FakeAnswer) {
  connector = await fakeConnector(deals === undefined ? { symbol: spec } : { symbol: spec, deals })
  const app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot })
  mountTerminal(app, connector.source, temp.db, () => AT)
  const { asked, url } = connector
  const get = async (symbol = 'XAUUSD'): Promise<DefinitionAnswer> => (await (await app.request(`/api/terminal/definitions/${symbol}`)).json()) as DefinitionAnswer
  const post = (symbol = 'XAUUSD', init: RequestInit = {}) => app.request(`/api/terminal/definitions/${symbol}`, { method: 'POST', ...init })
  return { app, asked, url, get, post }
}

const definitions = (): number => (temp.db.prepare('SELECT COUNT(*) AS n FROM instruments').get() as { n: number }).n
const refusalOf = async (response: Response) => (await response.json()) as { error: string; answer: DefinitionAnswer }

/** What the terminal's own word stores: MT5, the login that answered, and the whole reading. By hand. */
const READ_FROM_TERMINAL = (accountId: string): Instrument => ({
  account_id: accountId, symbol: 'XAUUSD', ...FIGURES, value_source: 'MT5', ...NO_EVIDENCE, confirmed_login: LOGIN,
  spec_server: 'FeneFX-Server', spec_login: LOGIN, spec_contract_value_per_unit_minor: 10_000, spec_tick_value_per_unit_minor: 10_000,
  max_lot: 10_000, spec_read_at: STAMP, ...NO_FRAME, created_at: STAMP, updated_at: STAMP,
})

describe('a terminal whose two derivations agree', () => {
  it('shows what would be stored, for the account linked to the login that answered — and writes nothing', async () => {
    const { get, asked, url } = await journal(() => present(SPEC))

    expect(await get()).toEqual({
      connector_url: url,
      symbol: 'XAUUSD',
      account: fenefx,
      reading: { state: 'present', spec: SPEC },
      standing: null,
      definition: { state: 'from-terminal', figures: FIGURES },
    })
    // One read: the specification. The account's history is not asked for when there is nothing for a deal to settle.
    expect(asked).toEqual(['symbol XAUUSD'])
    expect(definitions()).toBe(0)
  })

  it('writes it once: 201 with the row — MT5, the login that answered, the six columns of the reading', async () => {
    const { post, asked } = await journal(() => present(SPEC))

    const response = await post()

    expect(response.status).toBe(201)
    expect(await response.json()).toEqual(READ_FROM_TERMINAL(fenefx.id))
    expect(getInstrument(temp.db, fenefx.id, 'XAUUSD')).toEqual(READ_FROM_TERMINAL(fenefx.id))
    expect(listInstruments(temp.db, fenefx.id)).toHaveLength(1)
    expect(asked).toEqual(['symbol XAUUSD'])
  })

  /**
   * The ruling: a figure never moves under the cards it prices. The terminal has changed its mind by the second
   * press — two decimals, another multiplier, other volumes — and none of it is written.
   */
  it('refuses a second definition with 409 and the one that stands, whatever the terminal says now', async () => {
    let now: BrokerSpec = SPEC
    const { post, get } = await journal(() => present(now))
    expect((await post()).status).toBe(201)

    now = { ...SPEC, price_scale: 100, value_per_unit_minor: 1000, contract_value_per_unit_minor: 1000, lot_step: 10, min_lot: 10, max_lot: 5000 }
    const second = await post()

    expect(second.status).toBe(409)
    const refusal = await refusalOf(second)
    expect(refusal.error).toBe('this account already defines this symbol, and a definition is not replaced')
    expect(refusal.answer.standing).toEqual(READ_FROM_TERMINAL(fenefx.id))
    expect(refusal.answer.definition).toBeNull()
    expect(getInstrument(temp.db, fenefx.id, 'XAUUSD')).toEqual(READ_FROM_TERMINAL(fenefx.id))
    expect(definitions()).toBe(1)
    // And the read says the same: the row that stands, and nothing offered in its place.
    expect(await get()).toMatchObject({ account: fenefx, standing: READ_FROM_TERMINAL(fenefx.id), definition: null })
  })

  /** Whose definition it is, is never sent: a body or a query naming another account is not read. */
  it('writes to the account linked to the terminal’s login, whatever account the request names', async () => {
    const other = createAccount(temp.db, makeAccount({ name: 'Alpari', mt5_account_number: 53_196_379 }))
    const { post } = await journal(() => present(SPEC))

    const response = await post(`XAUUSD?account=${other.id}`, { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ account_id: other.id, account: other.id, price_scale: 100 }) })

    expect(response.status).toBe(201)
    expect(listInstruments(temp.db, other.id)).toEqual([])
    expect(getInstrument(temp.db, fenefx.id, 'XAUUSD')).toEqual(READ_FROM_TERMINAL(fenefx.id))
  })

  /** The reason for the migration, through the route: the same symbol, two accounts, two scales, side by side. */
  it('leaves another account’s definition of the same symbol exactly as it was', async () => {
    const alpari = createAccount(temp.db, makeAccount({ name: 'Alpari', mt5_account_number: 53_196_379 }))
    const twoDecimals: Instrument = { ...READ_FROM_TERMINAL(alpari.id), price_scale: 100, confirmed_login: 53_196_379, spec_login: 53_196_379, spec_server: 'Alpari-MT5-Demo' }
    temp.db
      .prepare(
        `INSERT INTO instruments (${Object.keys(twoDecimals).join(', ')}) VALUES (${Object.keys(twoDecimals).map((column) => `@${column}`).join(', ')})`,
      )
      .run(twoDecimals)
    const { post, app } = await journal(() => present(SPEC))

    expect((await post()).status).toBe(201)

    expect(getInstrument(temp.db, alpari.id, 'XAUUSD')).toEqual(twoDecimals)
    const served = async (id: string) => ((await (await app.request(`/api/accounts/${id}/instruments`)).json()) as Instrument[]).map((row) => [row.symbol, row.price_scale])
    expect(await served(alpari.id)).toEqual([['XAUUSD', 100]])
    expect(await served(fenefx.id)).toEqual([['XAUUSD', 1000]])
  })
})

describe('a terminal that defines nothing for this journal', () => {
  it('names no account, offers nothing and writes nothing when its login is linked to no account', async () => {
    const stranger = { ...SPEC, account_login: 77_001 }
    const { get, post, asked } = await journal(() => present(stranger))

    expect(await get()).toMatchObject({ account: null, reading: { state: 'present', spec: stranger }, standing: null, definition: null })
    const response = await post()
    expect(response.status).toBe(409)
    expect((await refusalOf(response)).error).toBe('the terminal does not define this symbol for an account of this journal')
    expect(definitions()).toBe(0)
    expect(asked).toEqual(['symbol XAUUSD', 'symbol XAUUSD'])
  })

  /** `terminal.ts`'s rule (D-264): an answer about another symbol is a defect, never a definition of the one asked for. */
  it('reads an answer about another symbol as unreadable, and writes neither symbol', async () => {
    const { get, post } = await journal(() => present({ ...SPEC, symbol: 'XAUUSD.m' }))

    const answer = await get()
    expect(answer.reading).toEqual({ state: 'unreadable', detail: 'asked about XAUUSD and the connector answered about XAUUSD.m' })
    expect([answer.account, answer.definition]).toEqual([null, null])
    expect((await post()).status).toBe(409)
    expect(definitions()).toBe(0)
  })

  it.each<[string, FakeAnswer, DefinitionAnswer['reading']]>([
    ['no terminal behind the connector', { status: 503, body: { ok: false, reason: 'terminal', error: 'not running' } }, { state: 'absent', reason: 'terminal' }],
    ['a conversion the broker’s numbers made impossible', { status: 502, body: { ok: false, reason: 'conversion', error: 'volume 0.001 lots is not a whole hundredth of a lot' } }, { state: 'refused', detail: 'volume 0.001 lots is not a whole hundredth of a lot' }],
  ])('writes nothing on %s, and says which', async (_what, answer, reading) => {
    const { get, post } = await journal(() => answer)

    expect(await get()).toMatchObject({ account: null, reading, definition: null })
    expect((await post()).status).toBe(409)
    expect(definitions()).toBe(0)
  })

  /** A reading from before INSTR-1's connector — no `max_lot`, no `server` — is not a specification the journal can store. */
  it('reads a specification without the largest volume or the server as unreadable', async () => {
    const { get, post } = await journal(() => present(withoutColumns(SPEC, 'max_lot', 'server')))

    expect((await get()).reading.state).toBe('unreadable')
    expect((await post()).status).toBe(409)
    expect(definitions()).toBe(0)
  })

  it.each<[string, Partial<BrokerSpec>, string]>([
    ['a profit paid in another currency', { currency_profit: 'EUR' }, 'profit-currency'],
    ['a tick worth more one way than the other', { tick_value_symmetric: false }, 'asymmetric-tick-value'],
    ['a largest volume below the smallest', { min_lot: 10, max_lot: 9 }, 'volume-bounds'],
  ])('refuses %s with 409, naming it, and writes nothing', async (_what, bent, reason) => {
    const { get, post } = await journal(() => present({ ...SPEC, ...bent }))

    const answer = await get()
    expect(answer.account).toEqual(fenefx)
    expect(answer.definition).toMatchObject({ state: 'refused', refusals: [{ reason }] })
    const response = await post()
    expect(response.status).toBe(409)
    expect((await refusalOf(response)).answer.definition).toMatchObject({ state: 'refused', refusals: [{ reason }] })
    expect(definitions()).toBe(0)
  })

  it.each(['xauusd', 'XAUUSD.m', 'AB', 'ABCDEFGHIJKLM'])('answers 400 for %s — not a symbol the journal can hold — without asking the terminal', async (symbol) => {
    const { app, asked } = await journal(() => present(SPEC))

    for (const method of ['GET', 'POST']) {
      const response = await app.request(`/api/terminal/definitions/${symbol}`, { method })
      expect([method, response.status]).toEqual([method, 400])
      expect(await response.json()).toEqual({ error: 'a symbol the journal can hold is 3 to 12 capital letters and digits' })
    }
    expect(asked).toEqual([])
    expect(definitions()).toBe(0)
  })
})

/**
 * **The multiplier is never chosen** (D-259, owner's ruling 2026-10-12). When the terminal's tick pair and its
 * contract size derive different figures, only a closed deal of THIS login that one of them reproduces exactly — and
 * the other does not — may settle it. 4710 × 2 × 10000 ÷ 100000 = 942, the deal's profit; × 1000 gives 94.2.
 */
describe('a terminal whose two derivations differ', () => {
  const HISTORY = SYNTHETIC_THREE_DECIMAL_DEALS
  const PROVED = (accountId: string): Instrument => ({
    account_id: accountId, symbol: 'XAUUSD', ...FIGURES, value_source: 'MANUAL', confirmed_login: null,
    fill_login: LOGIN, fill_ticket: 'POSITION:12497401', fill_open_price_scaled: 4_187_692, fill_close_price_scaled: 4_192_402,
    fill_volume_lots_hundredths: 2, fill_profit_minor: 942,
    // Both derivations are kept as read: the tick pair's 1000 beside the contract's 10000, which the deal vouches for.
    spec_server: 'FeneFX-Server', spec_login: LOGIN, spec_contract_value_per_unit_minor: 10_000, spec_tick_value_per_unit_minor: 1000,
    max_lot: 10_000, spec_read_at: STAMP, ...NO_FRAME, created_at: STAMP, updated_at: STAMP,
  })

  it('is settled by a closed position of the same login that only the contract derivation reproduces', async () => {
    const { get, asked } = await journal(() => present(TORN), present(HISTORY))

    expect((await get()).definition).toEqual({ state: 'proved-by-deal', figures: FIGURES, fill: FILL, rejected: 1000 })
    expect(asked).toEqual(['symbol XAUUSD', 'deals'])
    expect(definitions()).toBe(0)
  })

  it('writes it as MANUAL with the six columns of the fill that proved it, no MetaTrader login, and the reading', async () => {
    const { post } = await journal(() => present(TORN), present(HISTORY))

    const response = await post()

    expect(response.status).toBe(201)
    expect(await response.json()).toEqual(PROVED(fenefx.id))
    expect(getInstrument(temp.db, fenefx.id, 'XAUUSD')).toEqual(PROVED(fenefx.id))
  })

  /**
   * The mirror, so the route is not preferring the contract size: the same prices at ten times the volume, paying a
   * tenth of what the contract size predicts — 9.42 where it says 94.20 — prove the tick pair's 1000. (At the
   * history's own 0.02 lot that would be 0.94, too little to prove anything: `LEAST_PROVING_PROFIT_MINOR`.)
   */
  it('is settled the other way by a deal only the tick derivation reproduces', async () => {
    const paidATenth: DealsSnapshot = { ...HISTORY, deals: HISTORY.deals.map((deal) => ({ ...deal, volume_lots_hundredths: 20, ...(deal.entry === 'OUT' ? { profit_minor: 942 } : {}) })) }
    const { post } = await journal(() => present(TORN), present(paidATenth))

    const response = await post()

    expect(response.status).toBe(201)
    expect(await response.json()).toMatchObject({ value_per_unit_minor: 1000, value_source: 'MANUAL', fill_profit_minor: 942, fill_volume_lots_hundredths: 20, spec_contract_value_per_unit_minor: 10_000, spec_tick_value_per_unit_minor: 1000 })
  })

  const nothingSettlesIt = async (deals: FakeAnswer | undefined, reason: string) => {
    const { get, post } = await journal(() => present(TORN), deals)
    const answer = await get()
    expect(answer.account).toEqual(fenefx)
    expect(answer.definition).toMatchObject({ state: 'refused', refusals: [{ reason, fromTickValue: 1000, fromContractSize: 10_000 }] })
    const response = await post()
    expect(response.status).toBe(409)
    expect((await refusalOf(response)).error).toBe('the terminal does not define this symbol for an account of this journal')
    expect(definitions()).toBe(0)
  }

  it('is refused with 409 — it needs a closed deal — when the history holds none on this symbol, and writes nothing', async () => {
    await nothingSettlesIt(present({ ...HISTORY, deals: HISTORY.deals.filter((deal) => deal.entry === 'IN') }), 'needs-a-closed-deal')
  })

  it('is refused the same way when the history cannot be read at all', async () => {
    await nothingSettlesIt({ status: 503, body: { ok: false, reason: 'terminal', error: 'not running' } }, 'needs-a-closed-deal')
    await connector?.close()
    await nothingSettlesIt(undefined, 'needs-a-closed-deal')
  })

  /** He switches logins between sessions (D-256): a deal that proves the figure on another login proves nothing here. */
  it('does not use a history read from another login, though its deal would prove the figure', async () => {
    await nothingSettlesIt(present({ ...HISTORY, account: { ...HISTORY.account, number: 53_196_379 } }), 'needs-a-closed-deal')
  })

  it('does not use deals quoted at another scale than the specification’s', async () => {
    const twoDecimals: DealsSnapshot = { ...HISTORY, deals: HISTORY.deals.map((deal) => ({ ...deal, price_scale: 100 })) }
    await nothingSettlesIt(present(twoDecimals), 'needs-a-closed-deal')
  })

  it('is refused — the deals prove nothing — when the one closed deal fits neither derivation', async () => {
    await nothingSettlesIt(present({ ...HISTORY, deals: HISTORY.deals.map((deal) => (deal.entry === 'OUT' ? { ...deal, profit_minor: 500 } : deal)) }), 'deals-prove-nothing')
  })
})
