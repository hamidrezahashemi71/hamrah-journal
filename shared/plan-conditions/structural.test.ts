import { describe, expect, it } from 'vitest'

import { cancelWhenOf, passedAlready } from '../plan-cancel.ts'
import type { Card } from '../schemas/card.ts'
import type { OhlcBar } from '../sp2l/bars.ts'
import { triggersOf, type MarketNow, type PlanToWatch } from './evaluate.ts'
import { planToWatch } from './watch.ts'

/**
 * **A structural cancel touched** (PLAN-CANCEL-1A, his rulings of 2026-11-20; D-1043, D-1044) — the engine's touch rule on
 * hand-built M1 bars, and how a card's level becomes the rule. Red-proofs, each against this file alone: `<` for "at or
 * below" — "a low at the level is a touch" red; the bar's high read for LE — "below the entry" red; `>` for "opening at or
 * after the level was set" — "a low inside the minute he set it" red; the position check dropped — "after a fill" red;
 * `settledOnly` dropped — "the bar still forming" red; the setAt clip dropped — "never before the plan's own save" red.
 */
const T0 = Date.UTC(2026, 10, 20, 11, 0) / 1000 // 11:00 broker
const bar = (minute: number, low: number, high: number): OhlcBar => ({ time: T0 + minute * 60, open: low, high, low, close: high })
const SHORT: PlanToWatch = {
  side: 'SHORT', invalidation: null, structural: { levelScaled: 356_000, when: 'LE', since: T0 }, oneRScaled: null, leg2: false, exitAt: null, writtenAt: T0,
}
const market = (bars: readonly OhlcBar[], over: Partial<MarketNow> = {}): MarketNow => ({ bars, position: null, quote: null, brokerNow: T0 + 3600, ...over })

describe('the touch — the EA’s Bid comparison, on settled M1 bars', () => {
  it('below the entry: a low at the level is a touch — inclusive — kept with its side, its extreme and the bar’s close', () => {
    const bars = [bar(0, 357_000, 357_500), bar(1, 356_000, 356_800), bar(2, 356_500, 357_000)]
    expect(triggersOf(SHORT, market(bars), new Set())).toEqual([{
      condition: 'STRUCTURAL_CANCEL', invalidation_kind: null, fired_time: T0 + 120, bar_time: T0 + 60, level_scaled: 356_000, price_scaled: 356_000, cancel_when: 'LE',
    }])
  })

  it('above the entry: its high at or above the level', () => {
    const up: PlanToWatch = { ...SHORT, structural: { levelScaled: 359_500, when: 'GE', since: T0 } }
    expect(triggersOf(up, market([bar(0, 358_000, 359_500), bar(1, 358_000, 358_100)]), new Set()).map((one) => [one.price_scaled, one.cancel_when])).toEqual([[359_500, 'GE']])
    expect(triggersOf(up, market([bar(0, 358_000, 359_499), bar(1, 358_000, 358_100)]), new Set())).toEqual([])
  })

  it('a low inside the minute he set it may have printed before: only a bar opening at or after the level was set counts', () => {
    const bars = [bar(0, 355_000, 357_000), bar(1, 357_000, 357_500), bar(2, 357_000, 357_500)]
    expect(triggersOf({ ...SHORT, structural: { levelScaled: 356_000, when: 'LE', since: T0 + 30 } }, market(bars), new Set())).toEqual([])
    expect(triggersOf(SHORT, market(bars), new Set())).toHaveLength(1)
  })

  it('the bar still forming does not count: a later bar must follow it', () => {
    expect(triggersOf(SHORT, market([bar(0, 357_000, 357_500), bar(1, 355_000, 357_000)]), new Set())).toEqual([])
  })

  it('after a fill nothing reads it: never while the position is held, and once kept never again', () => {
    const bars = [bar(0, 355_000, 357_000), bar(1, 357_000, 357_500)]
    expect(triggersOf(SHORT, market(bars, { position: { openedAt: T0 - 60 } }), new Set())).toEqual([])
    expect(triggersOf(SHORT, market(bars), new Set(['STRUCTURAL_CANCEL']))).toEqual([])
  })
})

describe('the card’s level as the rule (`watch.ts`, `plan-cancel.ts`)', () => {
  const CREATED = '2026-11-20T09:00:00.000Z' // 11:00 broker at UTC+2
  const card = (over: Partial<Card>): Card => ({
    symbol: 'XAUUSD', direction: 'SHORT', created_at: CREATED, day: '2026-11-20', entry_price_scaled: 358_250, stop_price_scaled: null,
    at_1r_action: null, leg2_condition: null, exit_by_minute: null, invalidation_kind: null, invalidation_level_scaled: null,
    structural_cancel_price_scaled: null, ...over,
  } as Card)

  it('below the entry, at or below; above, at or above; never the entry itself', () => {
    expect(cancelWhenOf(356_000, 358_250)).toBe('LE')
    expect(cancelWhenOf(359_000, 358_250)).toBe('GE')
    expect(cancelWhenOf(358_250, 358_250)).toBeNull()
  })

  it('the form’s one refusal by the market: a Bid that already touches it', () => {
    expect(passedAlready(356_000, 358_250, 355_900)).toBe(true)
    expect(passedAlready(356_000, 358_250, 356_000)).toBe(true)
    expect(passedAlready(356_000, 358_250, 357_000)).toBe(false)
    expect(passedAlready(359_000, 358_250, 359_000)).toBe(true)
  })

  it('a level with no entry is no rule; with one, its side and the moment it was set — never before the plan’s own save', () => {
    expect(planToWatch(card({ structural_cancel_price_scaled: 356_000, entry_price_scaled: null }), 120, 210)?.structural).toBeNull()
    expect(planToWatch(card({ structural_cancel_price_scaled: 356_000 }), 120, 210)?.structural).toEqual({ levelScaled: 356_000, when: 'LE', since: T0 })
    expect(planToWatch(card({ structural_cancel_price_scaled: 356_000 }), 120, 210, { structural: '2026-11-20T09:25:00.000Z' })?.structural?.since).toBe(T0 + 25 * 60)
    expect(planToWatch(card({ structural_cancel_price_scaled: 356_000 }), 120, 210, { structural: '2026-11-20T08:00:00.000Z' })?.structural?.since).toBe(T0)
  })

  it('the invalidation from its own moment too; the save stays the plan’s for everything else', () => {
    const watched = planToWatch(card({ invalidation_kind: 'M5_CLOSE_BEYOND', invalidation_level_scaled: 359_150 }), 120, 210, { invalidation: '2026-11-20T09:40:00.000Z' })
    expect(watched?.invalidation?.since).toBe(T0 + 40 * 60)
    expect(watched?.writtenAt).toBe(T0)
  })
})
