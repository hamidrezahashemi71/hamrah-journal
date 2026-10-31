import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Account } from '../../shared/schemas/account.ts'
import type { Deal, DealsSnapshot } from '../../shared/schemas/deal.ts'
import type { InstrumentFill } from '../../shared/schemas/instrument-fill.ts'
import type { BrokerSpec, SpecReading } from '../../shared/schemas/instrument-spec.ts'
import { createAccount, setAccountArchived } from '../repository/accounts.ts'
import { defineInstrument, definitionRow } from '../repository/define-instrument.ts'
import { getInstrument, listInstruments } from '../repository/instruments.ts'
import { DEALS } from '../test-support/deals-snapshot.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createInstrumentAuto, type InstrumentAuto } from './instrument-auto.ts'

/**
 * **The journal confirming XAUUSD on a new login by itself** (TERM-1 items 1–2, D-831, D-832) — his case of 2026-10-30:
 * Alpari-MT5-Demo, where 53196379 proved XAUUSD by a real fill (385735537, paid 5.26), and the new login 53238766.
 *
 * The terminal's reading is faked; the database, the repository's writes and the judging are real.
 * Red-proofs, each against this file alone: the server left out of the specification check; the memo skipped (a
 * reading asked on every look); the set-aside list ignored — each turned a case red.
 */
const AT = '2026-10-29T12:00:00+03:30'
const NOW = new Date('2026-10-30T16:49:00+03:30')
const SPEC: BrokerSpec = {
  symbol: 'XAUUSD', price_scale: 100, value_per_unit_minor: 1_000, contract_value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1, max_lot: 10_000,
  currency_profit: 'USD', account_currency: 'USD', account_login: 53_238_766, server: 'Alpari-MT5-Demo', tick_value_symmetric: true,
}
const PAID_526: InstrumentFill = { login: 53_196_379, ticket: 'POSITION:385735537', open_price_scaled: 414_674, close_price_scaled: 415_200, volume_lots_hundredths: 1, profit_minor: 526 }
const FIGURES = { price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 }

let temp: TempDb
let fresh: Account
let reading: (symbol: string) => SpecReading
let readSpecification: ReturnType<typeof vi.fn<(symbol: string) => Promise<SpecReading>>>
let auto: InstrumentAuto

const position = (id: number, open: number, close: number, profit_minor: number): Deal[] => [
  { ticket: `DEAL:${String(id)}`, order: id, position_id: id, symbol: 'XAUUSD', deal_type: 'BUY', entry: 'IN', price_scale: 100, price_scaled: open, volume_lots_hundredths: 1, commission_minor: 0, swap_minor: 0, profit_minor: 0, fee_minor: 0, broker_time_unix: 1_793_370_000 },
  { ticket: `DEAL:${String(id + 1)}`, order: id + 1, position_id: id, symbol: 'XAUUSD', deal_type: 'SELL', entry: 'OUT', price_scale: 100, price_scaled: close, volume_lots_hundredths: 1, commission_minor: 0, swap_minor: 0, profit_minor, fee_minor: 0, broker_time_unix: 1_793_370_300 },
]
const snapshotOf = (deals: Deal[] = [], server = 'Alpari-MT5-Demo'): Pick<DealsSnapshot, 'account' | 'deals'> => ({ account: { ...DEALS.account, number: 53_238_766, server }, deals })
const look = (deals: Deal[] = [], server?: string) => auto.look({ account: fresh, snapshot: snapshotOf(deals, server), now: NOW })

/** 53196379's proof, as `defineInstrument` stored it on its own account — a reading naming the server. */
function provedOnTheOldLogin(over: Partial<BrokerSpec> = {}): string {
  const old = createAccount(temp.db, makeAccount({ name: 'Alpari_Demo_2_53196379', mt5_account_number: 53_196_379 }))
  defineInstrument(temp.db, definitionRow(old.id, 'XAUUSD', FIGURES, PAID_526, { ...SPEC, account_login: 53_196_379, ...over }, AT))
  return old.id
}

beforeEach(() => {
  temp = makeTempDb('none')
  fresh = createAccount(temp.db, makeAccount({ name: 'Alpari-25K-FeneFX-2step', mt5_account_number: 53_238_766 }))
  reading = () => ({ state: 'present', spec: SPEC })
  readSpecification = vi.fn((symbol: string) => Promise.resolve(reading(symbol)))
  auto = createInstrumentAuto({ db: temp.db, terminal: { readSpecification }, report: () => undefined })
})
afterEach(() => {
  temp.cleanup()
})

describe('another login’s proof on the same server (item 1)', () => {
  it('confirms XAUUSD on 53238766 with no trade and no press, the evidence named', async () => {
    provedOnTheOldLogin()
    expect(await look()).toEqual({ confirmed: [{ symbol: 'XAUUSD', ticket: 'POSITION:385735537', from_login: 53_196_379, how: 'server' }], questions: [], refused: [] })
    expect(getInstrument(temp.db, fresh.id, 'XAUUSD')).toMatchObject({
      ...FIGURES, value_source: 'MANUAL', fill_login: 53_196_379, fill_ticket: 'POSITION:385735537', fill_profit_minor: 526,
      // This login's own reading, beside the other login's fill.
      spec_server: 'Alpari-MT5-Demo', spec_login: 53_238_766, spec_contract_value_per_unit_minor: 10_000, spec_tick_value_per_unit_minor: 1_000,
    })
  })

  it('takes nothing from another server, and asks the terminal nothing', async () => {
    provedOnTheOldLogin()
    expect(await look([], 'Alpari-MT5-Live')).toEqual({ confirmed: [], questions: [], refused: [] })
    expect(listInstruments(temp.db, fresh.id)).toEqual([])
    expect(readSpecification).not.toHaveBeenCalled()
  })

  it('refuses when this login’s digits differ, and says why', async () => {
    provedOnTheOldLogin()
    reading = () => ({ state: 'present', spec: { ...SPEC, price_scale: 1_000 } })
    expect(await look()).toEqual({ confirmed: [], questions: [], refused: [{ symbol: 'XAUUSD', from_login: 53_196_379, reason: 'digits', source: 'server' }] })
    expect(listInstruments(temp.db, fresh.id)).toEqual([])
  })

  it('does not take a reading the terminal gave for another login or server', async () => {
    provedOnTheOldLogin()
    reading = () => ({ state: 'present', spec: { ...SPEC, server: 'Alpari-MT5-Live' } })
    await look()
    expect(listInstruments(temp.db, fresh.id)).toEqual([])
  })

  it('takes a proof kept on an archived account', async () => {
    setAccountArchived(temp.db, provedOnTheOldLogin(), AT)
    expect((await look()).confirmed).toHaveLength(1)
  })
})

describe('the first proving deal of this login (item 2)', () => {
  it('confirms XAUUSD from 395290600 (paid 1.25), with the deal as evidence', async () => {
    expect((await look(position(395_290_600, 397_645, 397_770, 125))).confirmed).toEqual([{ symbol: 'XAUUSD', ticket: 'POSITION:395290600', from_login: 53_238_766, how: 'fill' }])
    expect(getInstrument(temp.db, fresh.id, 'XAUUSD')).toMatchObject({ ...FIGURES, value_source: 'MANUAL', fill_login: 53_238_766, fill_ticket: 'POSITION:395290600', fill_profit_minor: 125 })
  })

  it('leaves a deal that paid under 1.00 alone, and asks the terminal nothing', async () => {
    expect(await look(position(395_287_194, 397_645, 397_735, 90))).toEqual({ confirmed: [], questions: [], refused: [] })
    expect(readSpecification).not.toHaveBeenCalled()
  })

  it('asks the one question on a deal that fits neither figure — and, set aside, lets the next one decide', async () => {
    const odd = position(395_300_000, 397_645, 397_770, 300)
    expect(await look(odd)).toEqual({ confirmed: [], refused: [], questions: [{ symbol: 'XAUUSD', ticket: 'POSITION:395300000', predicted_minor: [13, 125], paid_minor: 300 }] })
    expect(listInstruments(temp.db, fresh.id)).toEqual([])
    auto.setAside(fresh.id, 'POSITION:395300000')
    expect(await look(odd)).toEqual({ confirmed: [], questions: [], refused: [] }) // «بله»: not asked again about that deal
    expect((await look([...odd, ...position(395_290_600, 397_645, 397_770, 125)])).confirmed).toEqual([{ symbol: 'XAUUSD', ticket: 'POSITION:395290600', from_login: 53_238_766, how: 'fill' }])
  })
})

describe('the pass itself', () => {
  it('asks the terminal nothing when nothing changed — the question stands without a second reading', async () => {
    const odd = position(395_300_000, 397_645, 397_770, 300)
    const first = await look(odd)
    expect(readSpecification).toHaveBeenCalledTimes(1)
    expect(await look(odd)).toEqual(first)
    expect(readSpecification).toHaveBeenCalledTimes(1)
  })

  it('writes once, whoever calls: a second look finds the row and reports nothing new', async () => {
    const deals = position(395_290_600, 397_645, 397_770, 125)
    expect((await look(deals)).confirmed).toHaveLength(1)
    expect((await look(deals)).confirmed).toEqual([])
    expect(listInstruments(temp.db, fresh.id)).toHaveLength(1)
  })

  it('writes nothing onto an account its terminal is not on, or an archived one', async () => {
    provedOnTheOldLogin()
    expect(await auto.look({ account: { ...fresh, mt5_account_number: 53_000_001 }, snapshot: snapshotOf(), now: NOW })).toEqual({ confirmed: [], questions: [], refused: [] })
    expect(await auto.look({ account: { ...fresh, archived_at: AT }, snapshot: snapshotOf(), now: NOW })).toEqual({ confirmed: [], questions: [], refused: [] })
    expect(listInstruments(temp.db, fresh.id)).toEqual([])
  })
})

/** `data-integrity-reviewer`'s pins on TERM-1: M1 (the memo), N4 (another scale). */
describe('what the pass is keyed on, and what it judges', () => {
  it('a read without a position’s opening leg settles nothing that the read with it would change', async () => {
    const both = position(395_290_600, 397_645, 397_770, 125)
    const closingOnly = both.filter((deal) => deal.entry === 'OUT')
    expect(await look(closingOnly)).toEqual({ confirmed: [], questions: [], refused: [] }) // half a position is no fill
    expect((await look(both)).confirmed).toEqual([{ symbol: 'XAUUSD', ticket: 'POSITION:395290600', from_login: 53_238_766, how: 'fill' }])
  })

  it('a deal at another scale on the same symbol is not evidence for this one', async () => {
    const elsewhere = position(395_290_700, 3_976_450, 3_977_700, 125).map((deal) => ({ ...deal, price_scale: 1_000 }))
    expect(await look(elsewhere)).toEqual({ confirmed: [], questions: [], refused: [] })
    expect(listInstruments(temp.db, fresh.id)).toEqual([])
  })
})

/** `data-integrity-reviewer`'s second S1: a server proof his own trade contradicts is evidence still — nothing is written. */
describe('another login’s proof against this login’s own trade', () => {
  it('writes neither figure: the proof is refused, and his trade does not then decide alone', async () => {
    provedOnTheOldLogin()
    const fitsTick = position(395_300_100, 397_000, 398_000, 100) // 1000 × 1 × 1000 / 10000: the tick pair's figure
    const outcome = await look(fitsTick)
    expect(outcome.confirmed).toEqual([])
    expect(outcome.refused).toEqual([{ symbol: 'XAUUSD', from_login: 53_196_379, reason: 'not-proved', source: 'server' }])
    expect(outcome.questions.map((question) => question.ticket)).toEqual(['POSITION:395300100'])
    expect(listInstruments(temp.db, fresh.id)).toEqual([])
  })
})

/** The third review's note 2: two logins of the server that disagree are judged with his trade, and nothing is written. */
describe('two proofs on the server that disagree', () => {
  it('write nothing, whichever of them his own trade fits', async () => {
    provedOnTheOldLogin()
    const other = createAccount(temp.db, makeAccount({ mt5_account_number: 53_080_421 })).id
    const PAID_100: InstrumentFill = { login: 53_080_421, ticket: 'POSITION:380000001', open_price_scaled: 397_000, close_price_scaled: 398_000, volume_lots_hundredths: 1, profit_minor: 100 }
    defineInstrument(temp.db, definitionRow(other, 'XAUUSD', { ...FIGURES, value_per_unit_minor: 1_000 }, PAID_100, { ...SPEC, account_login: 53_080_421 }, AT))
    const outcome = await look(position(395_290_600, 397_645, 397_770, 125))
    expect(outcome.confirmed).toEqual([])
    expect(outcome.refused).toEqual([{ symbol: 'XAUUSD', from_login: 53_196_379, reason: 'sources-disagree', source: 'server' }])
    expect(listInstruments(temp.db, fresh.id)).toEqual([])
  })
})
