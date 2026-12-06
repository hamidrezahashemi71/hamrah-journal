import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { planOutcomeOf, resultTradeOf, type PlanOutcome } from '../../../../shared/plan-outcome.ts'
import type { Card } from '../../../../shared/schemas/card.ts'
import { LanguageContext } from '../../../app/locale/useWords.ts'
import { VEIL } from '../../day-rules/veil.ts'
import { outcomeGroundOf } from './outcomeGround.ts'
import { planGroundOf } from './plan/ground.ts'
import { resultGroundOf } from './result/ground.ts'
import { tradeCompactNetOf, tradeGroundOf } from './trade/ground.ts'
import { TradeCompactNet } from './trade/outcome/TradeCompactNet.tsx'
import { lastCloseDay } from './trade/outcome/useTradeOutcome.ts'

/**
 * **A closed #trade and its #results wear their outcome's ground** (UX-13 item 2, note #N-X4FHS item 7; D-1151) — as a filled
 * #plan does (UX-11 item 17): a #trade its whole net's sign once closed WHOLE, a #result its OWN figure's sign once its trade
 * is closed whole (or it settles none), plain while open, at breakeven, or veiled; and in «فشرده» a closed trade's row
 * carries its net, «خالص», «••••» by the day of its last close (Q3 = B, ruled 2026-11-26). Static markup, no DOM (D-034).
 */
const TRADE = {
  id: 't', kind: 'TRADE', day: '2026-11-20', profit_minor: null, loss_minor: null, commission_minor: -700, swap_minor: 0, amount_minor: null,
  entry_price_scaled: 415_000, stop_price_scaled: 414_000, volume_lots_hundredths: 100, mt5_ticket: null, mt5_position_ticket: 'POSITION:1',
} as const satisfies Partial<Card>
/** A trade he typed: no ticket — never read as closed, nothing settles it. */
const TYPED = { ...TRADE, mt5_position_ticket: null }
const close = (id: string, day: string, profit: number, loss: number, closed: number | null) => ({
  id, kind: 'RESULT' as const, day, profit_minor: profit, loss_minor: loss, commission_minor: null, swap_minor: null, amount_minor: null,
  mt5_broker_time: null, occurred_at: `${day}T16:00:00+03:30`, closed_volume_lots_hundredths: closed,
})
const closedWith = (net: number): PlanOutcome => ({ state: 'closed', net_minor: net, last_day: '2026-11-20' })

describe('a figure’s ground — the one rule of the plan, the trade and the result', () => {
  it('profit or loss by the sign; none at exactly 0, none while veiled', () => {
    expect(outcomeGroundOf(12_550, false)).toBe('profit')
    expect(outcomeGroundOf(-3_700, false)).toBe('loss')
    expect(outcomeGroundOf(0, false)).toBe('plain')
    expect(outcomeGroundOf(12_550, true)).toBe('plain')
  })

  it('the plan’s ground reads it unchanged — a plan and its closed trade wear one colour', () => {
    for (const [net, veiled] of [[12_550, false], [-3_700, false], [0, false], [12_550, true]] as const) {
      const reading = { outcome: closedWith(net), veiled }
      expect(planGroundOf({ inactive: false, order: 'none', ...reading })).toBe(tradeGroundOf(reading))
    }
  })
})

describe('a #trade’s ground', () => {
  const ground = (settling: ReturnType<typeof close>[], veiled = false, trade: typeof TRADE | typeof TYPED = TRADE) =>
    tradeGroundOf({ outcome: planOutcomeOf(trade, settling), veiled })

  it('wears its whole net once closed whole — its own entry commission inside it, as its plan’s line says', () => {
    expect(ground([close('r1', '2026-11-20', 13_250, 0, 100)])).toBe('profit')
    expect(ground([close('r1', '2026-11-20', 6_000, 0, 50), close('r2', '2026-11-21', 0, 9_000, 50)])).toBe('loss')
  })

  it('is plain while open, closed in part, typed (never read as closed), at breakeven, or veiled', () => {
    expect(ground([])).toBe('plain')
    expect(ground([close('r1', '2026-11-20', 6_000, 0, 50)]), 'a part closed — the trade still open').toBe('plain')
    expect(ground([], false, TYPED)).toBe('plain')
    expect(ground([close('r1', '2026-11-20', 700, 0, 100)]), 'the entry commission eats the close: net 0').toBe('plain')
    expect(ground([close('r1', '2026-11-20', 13_250, 0, 100)], true)).toBe('plain')
  })

  it('breathes while open and live in MetaTrader — never while it cannot be told, never once closed whole (UX-13 item 3, D-1165)', () => {
    const live = (settling: ReturnType<typeof close>[], sign: 'live' | 'unknown' | 'none', veiled = false) =>
      tradeGroundOf({ outcome: planOutcomeOf(TRADE, settling), veiled }, sign)
    expect(live([], 'live')).toBe('breathing')
    expect(live([close('r1', '2026-11-20', 6_000, 0, 50)], 'live'), 'part closed, the rest still open there').toBe('breathing')
    expect(live([], 'unknown'), 'cannot be told: still').toBe('plain')
    expect(live([], 'none')).toBe('plain')
    expect(live([close('r1', '2026-11-20', 13_250, 0, 100)], 'live'), 'closed whole: its outcome, whatever a late read says').toBe('profit')
    expect(live([close('r1', '2026-11-20', 13_250, 0, 100)], 'live', true), 'closed whole and veiled: plain, never breathing').toBe('plain')
  })

  it('reads the veil of its LAST close’s day — a trade filed yesterday and closed today is today’s money', () => {
    expect(lastCloseDay(TRADE, [close('r1', '2026-11-21', 13_250, 0, 100)])).toBe('2026-11-21')
    expect(lastCloseDay(TRADE, [close('r1', '2026-11-20', 6_000, 0, 50), close('r2', '2026-11-22', 0, 9_000, 50)])).toBe('2026-11-22')
    expect(lastCloseDay(TRADE, [])).toBe('2026-11-20')
  })
})

describe('a #result’s ground — its own figure’s sign, once its trade is closed whole', () => {
  // His four results whose sign differs from their trade's net (the plan's §1.2): each wears its OWN figure.
  it.each([
    ['96440, 2026-10-29: a part in profit of a trade that lost', 531, -1_251, 'profit'],
    ['96440, 2026-10-29: the other part in profit', 1_200, -1_251, 'profit'],
    ['FeneFX cup, 2026-10-14: a part at a loss of a trade that won', -9_292, 3_847, 'loss'],
    ['2026-10-27: +0.12 on a trade the entry commission took to 0.00', 12, 0, 'profit'],
  ] as const)('%s', (_case, own, tradeNet, wears) => {
    expect(resultGroundOf({ net_minor: own, trade: closedWith(tradeNet), veiled: false })).toBe(wears)
  })

  it('a close he typed settles none — closed by nature: its own sign', () => {
    const trade = resultTradeOf({ settles_card_id: null }, null, [])
    expect(trade.state).toBe('none')
    expect(resultGroundOf({ net_minor: 4_200, trade, veiled: false })).toBe('profit')
  })

  it('plain: a part of a trade still open, a trade the day does not hold, a veiled day, a flat close', () => {
    const part = close('r1', '2026-11-20', 6_000, 0, 50)
    expect(resultGroundOf({ net_minor: 6_000, trade: resultTradeOf({ settles_card_id: 't' }, TRADE, [part]), veiled: false })).toBe('plain')
    const elsewhere = resultTradeOf({ settles_card_id: 't' }, null, [])
    expect(elsewhere.state).toBe('elsewhere')
    expect(resultGroundOf({ net_minor: 6_000, trade: elsewhere, veiled: false })).toBe('plain')
    expect(resultGroundOf({ net_minor: 6_000, trade: closedWith(5_300), veiled: true })).toBe('plain')
    expect(resultGroundOf({ net_minor: 0, trade: closedWith(-700), veiled: false })).toBe('plain')
  })

  it('its trade on the day, closed whole by it: its own sign', () => {
    const last = close('r1', '2026-11-20', 13_250, 0, 100)
    expect(resultGroundOf({ net_minor: 13_250, trade: resultTradeOf({ settles_card_id: 't' }, TRADE, [last]), veiled: false })).toBe('profit')
  })
})

describe('«فشرده»: a closed trade’s row carries its net, «خالص» (Q3 = B)', () => {
  const row = (net: number, veiled: boolean, language: 'en' | 'fa' = 'en'): string =>
    renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(TradeCompactNet, { net_minor: net, veiled })))
  const text = (markup: string): string => markup.replace(/<[^>]+>/g, '')

  it('closed whole: the word and the whole net, signed — its entry commission inside it', () => {
    expect(tradeCompactNetOf({ outcome: planOutcomeOf(TRADE, [close('r1', '2026-11-20', 13_250, 0, 100)]), veiled: false })).toBe(12_550)
    expect(text(row(12_550, false))).toBe('Net +125.50')
    expect(text(row(12_550, false, 'fa'))).toBe('خالص +125.50')
    expect(text(row(-3_700, false))).toBe('Net −37.00')
    expect(text(row(0, false))).toBe('Net 0.00')
  })

  it('«••••» while the day of its last close is veiled — the figure not in the page at all', () => {
    const veiled = row(12_550, true)
    expect(text(veiled)).toBe(`Net ${VEIL}`)
    expect(veiled).not.toContain('125.50')
  })

  it('no figure while open, closed only in part or typed — never the partial net', () => {
    expect(tradeCompactNetOf({ outcome: planOutcomeOf(TRADE, []), veiled: false })).toBeNull()
    expect(tradeCompactNetOf({ outcome: planOutcomeOf(TRADE, [close('r1', '2026-11-20', 6_000, 0, 50)]), veiled: false })).toBeNull()
    expect(tradeCompactNetOf({ outcome: planOutcomeOf(TYPED, []), veiled: false })).toBeNull()
  })
})
