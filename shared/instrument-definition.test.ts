import { describe, expect, it } from 'vitest'

import { DEALS } from '../server/test-support/deals-snapshot.ts'
import { ALPARI_READING } from '../server/test-support/instrument-row.ts'
import { closedFillsOf, definitionFor, definitionFrom, LEAST_PROVING_PROFIT_MINOR, mayDefine } from './instrument-definition.ts'
import type { Deal } from './schemas/deal.ts'
import type { InstrumentFill } from './schemas/instrument-fill.ts'
import { BrokerSpecSchema, type BrokerSpec } from './schemas/instrument-spec.ts'

/**
 * **What may be stored as an account's definition of a symbol, and which definition prices a card** (INSTR-1).
 *
 * The multiplier decided here is the factor on every money figure the account will ever show, so every expected value
 * below is worked out by hand from numbers the repo already holds as his (SPEC.md §6), never by running the code:
 *
 * - **Alpari's XAUUSD, as his terminal answered on 2026-10-06** (D-259): tick value 0.1 at tick size 0.01 derives
 *   1000; a 100-ounce contract derives 10000. Two derivations of one figure, a factor of ten apart.
 * - **His fill on the closed login 53080421** (migration 0002): 0.02 lot, 4394.12 → 4389.41, 9.42. Distance 471
 *   points × 2 hundredths × V ÷ (100 × 100): V = 10000 gives 942, exactly; V = 1000 gives 94.2, which rounds to 94.
 * - **His 2026-10-06 deals on 53196379** (`DEALS`): position 385735537, 0.01 lot, 4146.74 → 4152.00, 5.26 — 526 × 1 ×
 *   10000 ÷ 10000 = 526; and position 385816903, 0.15 lot, 4173.53 → 4160.98, −188.25 — 1255 × 15 × 10000 ÷ 10000 = 18825.
 *
 * Red-proofs: pending the main session (this file's author may not edit `instrument-definition.ts`). In
 * `definitionFrom`: return `fromTick` in the `contractProof` branch; drop `&& !predicts(fromTick, fill)`; drop the
 * `tickProof === undefined` half of either condition (the one-each case writes); move the `===` agreement test above
 * the refusals. In `closedFillsOf`: drop the volume comparison; drop `closing.profit_minor === 0`. In `definitionFor`:
 * drop the `owners.size > 1` throw.
 */

/** Alpari's XAUUSD exactly as read on 2026-10-06 — `instrument-spec.test.ts`'s fixture, with what INSTR-1 added. */
function alpari(overrides: Partial<BrokerSpec> = {}): BrokerSpec {
  return BrokerSpecSchema.parse({
    symbol: 'XAUUSD', price_scale: 100, value_per_unit_minor: 1000, contract_value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1,
    ...ALPARI_READING, currency_profit: 'USD', account_currency: 'USD', account_login: 53_196_379, tick_value_symmetric: true, ...overrides,
  })
}

/** His fill of migration 0002: a long that lost 9.42. */
const OLDER: InstrumentFill = { login: 53_080_421, ticket: 'POSITION:379255155', open_price_scaled: 439_412, close_price_scaled: 438_941, volume_lots_hundredths: 2, profit_minor: -942 }
/**
 * The same prices at ten times the volume, paying what the TICK derivation predicts: 471 × 20 × 1000 ÷ 10000 = 942.
 * Synthetic: no broker paid him this. (At his 0.02 lot the tick derivation predicts 0.94 — too little to prove anything.)
 */
const AS_THE_TICK_VALUE_SAYS: InstrumentFill = { ...OLDER, ticket: 'POSITION:900000001', volume_lots_hundredths: 20, profit_minor: -942 }
const FROM_TICK = { price_scale: 100, value_per_unit_minor: 1000, lot_step: 1, min_lot: 1 }
const FROM_CONTRACT = { price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 }
const DISAGREEMENT = { fromTickValue: 1000, fromContractSize: 10_000 }

describe('definitionFor — the one lookup of a definition by symbol', () => {
  const HIS = '0a0a0a0a-0000-4000-8000-00000000000a'
  const OTHER = '0b0b0b0b-0000-4000-8000-00000000000b'
  const gold = { account_id: HIS, symbol: 'XAUUSD', price_scale: 100 }
  const index = { account_id: HIS, symbol: 'US30', price_scale: 10 }

  it('finds the account’s definition of the symbol, the row itself', () => {
    expect(definitionFor([index, gold], 'XAUUSD')).toBe(gold)
    expect(definitionFor([index, gold], 'US30')).toBe(index)
  })

  it('answers null for a symbol the account does not define — never the nearest, never the first', () => {
    expect(definitionFor([index, gold], 'EURUSD')).toBeNull()
    expect(definitionFor([index, gold], 'xauusd')).toBeNull()
    expect(definitionFor([index, gold], 'XAUUSD.m')).toBeNull()
    expect(definitionFor([], 'XAUUSD')).toBeNull()
  })

  it('answers null for a card with no symbol', () => {
    expect(definitionFor([index, gold], null)).toBeNull()
    expect(definitionFor([index, gold], undefined)).toBeNull()
  })

  /**
   * The reason this function exists. A list holding two accounts' rows has two XAUUSDs — one at two decimals and one
   * at three — and `.find` would price a card with whichever came first. It is refused whole, loudly.
   */
  it('THROWS on a list that spans two accounts, rather than pick one of two definitions', () => {
    const theirs = { account_id: OTHER, symbol: 'XAUUSD', price_scale: 1000 }
    expect(() => definitionFor([gold, theirs], 'XAUUSD')).toThrow(/spans more than one account/)
    expect(() => definitionFor([theirs, gold], 'XAUUSD')).toThrow(/spans more than one account/)
  })

  it('throws on such a list whatever is asked of it — a symbol only one of them defines, or none at all', () => {
    const theirs = { account_id: OTHER, symbol: 'EURUSD', price_scale: 100_000 }
    expect(() => definitionFor([gold, theirs], 'EURUSD')).toThrow(/spans more than one account/)
    expect(() => definitionFor([gold, theirs], 'US30')).toThrow(/spans more than one account/)
    expect(() => definitionFor([gold, theirs], null)).toThrow(/spans more than one account/)
  })

  /** The calculator's narrowed rows carry no owner (`InstrumentSpec`); a list of those is one account's by construction. */
  it('takes rows that name no account, and finds among them', () => {
    const narrowed = [{ symbol: 'XAUUSD', price_scale: 100 }, { symbol: 'US30', price_scale: 10 }]
    expect(definitionFor(narrowed, 'US30')).toBe(narrowed[1])
  })
})

describe('closedFillsOf — a closed position as the one fill it is', () => {
  const deal = (overrides: Partial<Deal>): Deal => ({
    ticket: 'DEAL:900000001', order: 900_000_001, position_id: 379_255_155, symbol: 'XAUUSD', deal_type: 'BUY', entry: 'IN',
    price_scale: 100, price_scaled: 439_412, volume_lots_hundredths: 2, commission_minor: -14, swap_minor: 0, profit_minor: 0, fee_minor: 0,
    broker_time_unix: 1_790_000_000, ...overrides,
  })
  /** His 0002 fill as the two deals it was: bought 0.02 at 4394.12, sold 0.02 at 4389.41 for −9.42. */
  const OPEN = deal({})
  const CLOSE = deal({ ticket: 'DEAL:900000002', order: 900_000_002, deal_type: 'SELL', entry: 'OUT', price_scaled: 438_941, profit_minor: -942 })

  it('makes one fill of one opening and one closing deal of the same volume — the closing deal’s profit, signed', () => {
    expect(closedFillsOf([OPEN, CLOSE], 'XAUUSD', 53_080_421)).toEqual([OLDER])
    // The order of the read is not the order of the position.
    expect(closedFillsOf([CLOSE, OPEN], 'XAUUSD', 53_080_421)).toEqual([OLDER])
  })

  /** The commission is the deal's own and is not in `profit` (D-270's trap): the fill carries the profit alone. */
  it('carries the profit alone — not the commission, not the swap', () => {
    const [fill] = closedFillsOf([OPEN, { ...CLOSE, commission_minor: -14, swap_minor: -30 }], 'XAUUSD', 53_080_421)
    expect(fill?.profit_minor).toBe(-942)
  })

  it('reads his own 2026-10-06: two closed gold positions, and nothing of the US30 that was still open', () => {
    expect(closedFillsOf(DEALS.deals, 'XAUUSD', 53_196_379)).toEqual([
      { login: 53_196_379, ticket: 'POSITION:385735537', open_price_scaled: 414_674, close_price_scaled: 415_200, volume_lots_hundredths: 1, profit_minor: 526 },
      { login: 53_196_379, ticket: 'POSITION:385816903', open_price_scaled: 417_353, close_price_scaled: 416_098, volume_lots_hundredths: 15, profit_minor: -18_825 },
    ])
    expect(closedFillsOf(DEALS.deals, 'US30', 53_196_379)).toEqual([])
  })

  it.each<[string, Deal[]]>([
    ['a partial close — half the volume', [OPEN, { ...CLOSE, volume_lots_hundredths: 1, profit_minor: -471 }]],
    ['a position closed in two parts', [OPEN, { ...CLOSE, volume_lots_hundredths: 1, profit_minor: -471 }, { ...CLOSE, ticket: 'DEAL:900000003', volume_lots_hundredths: 1, profit_minor: -471 }]],
    ['a position opened in two parts', [OPEN, { ...OPEN, ticket: 'DEAL:900000004' }, { ...CLOSE, volume_lots_hundredths: 4 }]],
    ['a closing deal whose opening is not in the read', [CLOSE]],
    ['a position still open', [OPEN]],
    ['a close that paid nothing', [OPEN, { ...CLOSE, profit_minor: 0 }]],
    ['a reversal', [OPEN, { ...CLOSE, entry: 'INOUT' }]],
    ['a close by an opposite position', [OPEN, { ...CLOSE, entry: 'OUT_BY' }]],
    ['two deals at two scales', [OPEN, { ...CLOSE, price_scale: 1000, price_scaled: 4_389_410 }]],
    ['another symbol’s position', [{ ...OPEN, symbol: 'US30' }, { ...CLOSE, symbol: 'US30' }]],
    ['no deals at all', []],
  ])('makes nothing of %s — left out, never approximated', (_what, deals) => {
    expect(closedFillsOf(deals, 'XAUUSD', 53_080_421)).toEqual([])
  })

  it('keeps each position apart, and leaves out only the one that is not a clean pair', () => {
    const partial = [deal({ position_id: 5, ticket: 'DEAL:900000005' }), deal({ position_id: 5, ticket: 'DEAL:900000006', entry: 'OUT', volume_lots_hundredths: 1, profit_minor: -471 })]
    expect(closedFillsOf([OPEN, ...partial, CLOSE], 'XAUUSD', 53_080_421)).toEqual([OLDER])
  })
})

describe('definitionFrom — what may be stored, or why nothing may', () => {
  it('takes the terminal’s word when its two derivations agree, and reads no deal to do it', () => {
    const agreeing = alpari({ value_per_unit_minor: 10_000 })
    expect(definitionFrom(agreeing, [])).toEqual({ state: 'from-terminal', figures: FROM_CONTRACT })
    // A deal is evidence only for a disagreement: handed one that fits nothing, the answer does not change.
    expect(definitionFrom(agreeing, [{ ...OLDER, profit_minor: -1 }])).toEqual({ state: 'from-terminal', figures: FROM_CONTRACT })
  })

  /** The four figures are the reading's own — a three-decimal quote stores a scale of 1000 (synthetic, the second broker's shape). */
  it('stores the reading’s own scale, step and smallest lot', () => {
    const fenefx = alpari({ price_scale: 1000, value_per_unit_minor: 10_000, lot_step: 10, min_lot: 10, account_login: 96_938, server: 'FeneFX-Server' })
    expect(definitionFrom(fenefx, [])).toEqual({ state: 'from-terminal', figures: { price_scale: 1000, value_per_unit_minor: 10_000, lot_step: 10, min_lot: 10 } })
  })

  it('refuses his broker when no closed deal is there to settle it — naming both derivations, choosing neither', () => {
    expect(definitionFrom(alpari(), [])).toEqual({ state: 'refused', refusals: [{ reason: 'needs-a-closed-deal', ...DISAGREEMENT }] })
  })

  /** 471 × 2 × 10000 ÷ 10000 = 942, which he was charged; 471 × 2 × 1000 ÷ 10000 = 94.2 → 94, which he was not. */
  it('is proved by his fill, which only the contract derivation reproduces — and says which figure it rejected', () => {
    expect(definitionFrom(alpari(), [OLDER])).toEqual({ state: 'proved-by-deal', figures: FROM_CONTRACT, fill: OLDER, rejected: 1000 })
  })

  it('is proved by his own 2026-10-06 history, read through closedFillsOf — the first deal that settles it is the one kept', () => {
    const fills = closedFillsOf(DEALS.deals, 'XAUUSD', 53_196_379)
    expect(definitionFrom(alpari(), fills)).toEqual({
      state: 'proved-by-deal',
      figures: FROM_CONTRACT,
      fill: { login: 53_196_379, ticket: 'POSITION:385735537', open_price_scaled: 414_674, close_price_scaled: 415_200, volume_lots_hundredths: 1, profit_minor: 526 },
      rejected: 1000,
    })
  })

  /** The mirror, so the function is not simply preferring the contract size: here the money says 1000. */
  it('is proved the other way by a deal only the tick derivation reproduces', () => {
    expect(definitionFrom(alpari(), [AS_THE_TICK_VALUE_SAYS])).toEqual({ state: 'proved-by-deal', figures: FROM_TICK, fill: AS_THE_TICK_VALUE_SAYS, rejected: 10_000 })
  })

  it.each<[string, InstrumentFill[]]>([
    ['one deal that fits neither — 5.00 where 9.42 or 0.94 was predicted', [{ ...OLDER, profit_minor: -500 }]],
    ['a profit one cent out', [{ ...OLDER, profit_minor: -943 }]],
    ['the balance change, which is the profit less commission', [{ ...OLDER, profit_minor: -956 }]],
    ['a deal that opened and closed at one price', [{ ...OLDER, close_price_scaled: OLDER.open_price_scaled }]],
    ['one deal for each derivation — two brokers’ worth of evidence', [OLDER, AS_THE_TICK_VALUE_SAYS]],
    ['one deal for each, the other way round', [AS_THE_TICK_VALUE_SAYS, OLDER]],
  ])('proves nothing from %s, and stores nothing', (_what, fills) => {
    const definition = definitionFrom(alpari(), fills)
    expect(definition).toEqual({ state: 'refused', refusals: [{ reason: 'deals-prove-nothing', ...DISAGREEMENT, deals: fills.length }] })
    expect(mayDefine(definition)).toBe(false)
  })

  /**
   * A payment pins the multiplier to a window as wide, in proportion, as one minor unit is to the payment. 0.01 lot
   * closed one tick away pays 1 minor under the contract derivation (1 × 1 × 10000 ÷ 10000) and 0 under the tick one —
   * and would under any multiplier from 5000 to 14999. It is left out, so there is no deal to settle it.
   */
  it.each([
    ['1 minor — 0.01 lot, one tick', { open_price_scaled: 439_412, close_price_scaled: 439_411, volume_lots_hundredths: 1, profit_minor: -1 }],
    ['0.99 — one minor short of the least', { open_price_scaled: 439_412, close_price_scaled: 439_313, volume_lots_hundredths: 1, profit_minor: -99 }],
  ])('takes no proof from a deal that paid %s', (_what, small) => {
    expect(LEAST_PROVING_PROFIT_MINOR).toBe(100)
    expect(definitionFrom(alpari(), [{ ...OLDER, ...small }])).toEqual({ state: 'refused', refusals: [{ reason: 'needs-a-closed-deal', ...DISAGREEMENT }] })
  })

  it('takes the proof of a deal that paid exactly 1.00', () => {
    // 100 scaled units × 0.01 lot × 10000 ÷ 10000 = 100 minor; the tick derivation predicts 10.
    const least: InstrumentFill = { ...OLDER, close_price_scaled: 439_312, volume_lots_hundredths: 1, profit_minor: -100 }
    expect(definitionFrom(alpari(), [least])).toMatchObject({ state: 'proved-by-deal', figures: FROM_CONTRACT, fill: least })
  })

  it('is still proved when a deal that fits neither sits beside one that settles it', () => {
    expect(definitionFrom(alpari(), [{ ...OLDER, ticket: 'POSITION:900000009', profit_minor: -500 }, OLDER])).toMatchObject({ state: 'proved-by-deal', figures: FROM_CONTRACT, fill: OLDER })
  })

  describe('the three refusals that no deal can lift', () => {
    it('refuses a profit paid in another currency: the multiplier would move with a rate', () => {
      expect(definitionFrom(alpari({ value_per_unit_minor: 10_000, currency_profit: 'EUR' }), [])).toEqual({
        state: 'refused', refusals: [{ reason: 'profit-currency', currencyProfit: 'EUR', accountCurrency: 'USD' }],
      })
    })

    it('refuses a tick worth more one way than the other', () => {
      expect(definitionFrom(alpari({ value_per_unit_minor: 10_000, tick_value_symmetric: false }), [])).toEqual({ state: 'refused', refusals: [{ reason: 'asymmetric-tick-value' }] })
    })

    it('refuses a largest volume below the smallest, and takes one equal to it', () => {
      expect(definitionFrom(alpari({ value_per_unit_minor: 10_000, min_lot: 10, max_lot: 9 }), [])).toEqual({ state: 'refused', refusals: [{ reason: 'volume-bounds', minLot: 10, maxLot: 9 }] })
      expect(definitionFrom(alpari({ value_per_unit_minor: 10_000, min_lot: 10, max_lot: 10 }), []).state).toBe('from-terminal')
    })

    it('names every one that applies, in that order, and never reaches the multiplier', () => {
      const broken = alpari({ currency_profit: 'EUR', tick_value_symmetric: false, min_lot: 10, max_lot: 9 })
      expect(definitionFrom(broken, [OLDER])).toEqual({
        state: 'refused',
        refusals: [
          { reason: 'profit-currency', currencyProfit: 'EUR', accountCurrency: 'USD' },
          { reason: 'asymmetric-tick-value' },
          { reason: 'volume-bounds', minLot: 10, maxLot: 9 },
        ],
      })
    })

    it('is not lifted by a deal that would otherwise prove the figure', () => {
      expect(definitionFrom(alpari({ tick_value_symmetric: false }), [OLDER]).state).toBe('refused')
    })
  })
})

describe('mayDefine — the single place that decides a definition may be written', () => {
  it('lets a definition the terminal vouches for, and one a deal proved, be written', () => {
    expect(mayDefine(definitionFrom(alpari({ value_per_unit_minor: 10_000 }), []))).toBe(true)
    expect(mayDefine(definitionFrom(alpari(), [OLDER]))).toBe(true)
  })

  it('lets nothing refused be written', () => {
    expect(mayDefine(definitionFrom(alpari(), []))).toBe(false)
    expect(mayDefine(definitionFrom(alpari({ currency_profit: 'EUR' }), [OLDER]))).toBe(false)
  })
})
