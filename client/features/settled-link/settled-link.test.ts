import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Card } from '../../../shared/schemas/card.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { DayCardsContext } from '../cards/dayCards.ts'
import { SettlementsContext } from '../cards/settlements/settlements.ts'
import { DayRulesContext, type DayRulesState } from '../day-rules/dayRules.ts'
import type { DayRulesToday } from '../../../shared/schemas/day-mood.ts'
import { pairsOf, planOfTrade, settledTradeOf, tradeOfPlan } from './pairs.ts'
import { GoToCardContext, PlanTradeLine, SettledTradeLine, TradePlanLine } from './SettledTradeLine.tsx'

/**
 * **A #result's line to its #trade, and the pair the hover outlines** (UX-8 B4, D-980; no DOM layer here, D-034) —
 * and **a #plan's and its #trade's lines to each other** (UX-9 4d, D-1012), by the same rule. Same day only: a card on
 * another day, deleted, or not named gives no line. Red-proofs, this file alone: `settledTradeOf` ignoring the day —
 * the other-day case goes red; `planOfTrade` ignoring the day, and `pairsOf` without `from_plan_card_id` — each red.
 */
const DAY = '2026-11-11'
const id = (n: number): string => `11111111-0000-4000-8000-00000000000${String(n)}`
const at = (time: string): string => `${DAY}T${time}:00+03:30`
const TRADE = { id: id(1), day: DAY, deleted_at: null, settles_card_id: null, from_plan_card_id: id(5), occurred_at: at('10:55') }
const RESULT = { id: id(2), day: DAY, deleted_at: null, settles_card_id: id(1), from_plan_card_id: null }
const PART = { id: id(3), day: DAY, deleted_at: null, settles_card_id: id(1), from_plan_card_id: null }
const NOTE = { id: id(4), day: DAY, deleted_at: null, settles_card_id: null, from_plan_card_id: null, occurred_at: at('09:00') }
const PLAN = { id: id(5), account_id: id(9), day: DAY, deleted_at: null, settles_card_id: null, from_plan_card_id: null, occurred_at: at('10:42') }

type Lists = readonly Partial<Card>[]
const render = (tree: ReactNode, dayCards: Lists, goTo: ((cardId: string) => void) | null, language: 'fa' | 'en'): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: language },
    createElement(DayCardsContext, { value: dayCards as readonly Card[] }, createElement(GoToCardContext, { value: goTo }, tree))))

describe('the trade a result closed', () => {
  it('is the day’s own card it names — never another day’s, a deleted one, or none', () => {
    expect(settledTradeOf(RESULT, [NOTE, TRADE])).toBe(TRADE)
    expect(settledTradeOf(RESULT, [{ ...TRADE, day: '2026-11-10' }])).toBeNull()
    expect(settledTradeOf(RESULT, [{ ...TRADE, deleted_at: `${DAY}T11:00:00+03:30` }])).toBeNull()
    expect(settledTradeOf(NOTE, [TRADE])).toBeNull()
    expect(settledTradeOf(RESULT, [NOTE])).toBeNull()
  })

  it('pairs both ways — a trade closed in parts with each of its results, and with its plan — and only cards both in the list', () => {
    const pairs = pairsOf([TRADE, RESULT, PART, NOTE, PLAN])
    expect(pairs.get(TRADE.id)).toEqual([PLAN.id, RESULT.id, PART.id])
    expect(pairs.get(RESULT.id)).toEqual([TRADE.id])
    expect(pairs.get(PLAN.id)).toEqual([TRADE.id])
    expect(pairs.has(NOTE.id)).toBe(false)
    expect(pairsOf([RESULT, NOTE]).size).toBe(0)
    expect(pairsOf([TRADE]).size).toBe(0) // its plan not drawn: nothing to outline
  })
})

describe('a plan and the trade recorded from it (UX-9 4d)', () => {
  it('the trade’s plan is the day’s own card it names — never another day’s, a deleted one, or none', () => {
    expect(planOfTrade(TRADE, [NOTE, PLAN])).toBe(PLAN)
    expect(planOfTrade(TRADE, [{ ...PLAN, day: '2026-11-10' }])).toBeNull()
    expect(planOfTrade(TRADE, [{ ...PLAN, deleted_at: at('11:00') }])).toBeNull()
    expect(planOfTrade(NOTE, [PLAN])).toBeNull()
  })

  it('the plan’s trade is the earliest of the day’s live trades recorded from it', () => {
    const later = { ...TRADE, id: id(6), occurred_at: at('11:30') }
    expect(tradeOfPlan(PLAN, [later, TRADE, NOTE])).toBe(TRADE)
    expect(tradeOfPlan(PLAN, [{ ...TRADE, deleted_at: at('12:00') }, later])).toBe(later)
    expect(tradeOfPlan(PLAN, [{ ...TRADE, day: '2026-11-12' }])).toBeNull()
    expect(tradeOfPlan(NOTE, [TRADE])).toBeNull()
  })

  it('draws «معاملهٔ 10:55 · رفتن به معامله» on the plan and «از پلن 10:42 · رفتن به پلن» on the trade', () => {
    const onPlan = render(createElement(PlanTradeLine, { card: PLAN, currency: 'USD' }), [PLAN, TRADE], () => undefined, 'fa')
    expect(onPlan).toContain('معاملهٔ 10:55')
    expect(onPlan).toContain('رفتن به معامله')
    expect(onPlan).toContain(`data-plan-link="${TRADE.id}"`)
    const onTrade = render(createElement(TradePlanLine, { card: TRADE }), [PLAN, TRADE], () => undefined, 'fa')
    expect(onTrade).toContain('از پلن 10:42')
    expect(onTrade).toContain('رفتن به پلن')
    expect(onTrade).toContain(`data-plan-link="${PLAN.id}"`)
    expect(render(createElement(TradePlanLine, { card: TRADE }), [PLAN, TRADE], () => undefined, 'en')).toContain('From the plan of 10:42')
  })

  it('outside the day list, the time alone; with no linked card on the day, nothing', () => {
    expect(render(createElement(TradePlanLine, { card: TRADE }), [PLAN], null, 'fa')).not.toContain('data-plan-go')
    expect(render(createElement(PlanTradeLine, { card: PLAN, currency: 'USD' }), [PLAN, NOTE], () => undefined, 'fa')).toBe('')
    expect(render(createElement(TradePlanLine, { card: TRADE }), [{ ...PLAN, day: '2026-11-10' }], () => undefined, 'fa')).toBe('')
  })
})

describe('the line on the result', () => {
  const line = (dayCards: Lists, goTo: ((cardId: string) => void) | null, language: 'fa' | 'en' = 'fa'): string =>
    render(createElement(SettledTradeLine, { card: RESULT }), dayCards, goTo, language)

  it('says the trade’s time, and offers the press inside the day list', () => {
    const markup = line([TRADE], () => undefined)
    expect(markup).toContain('از معاملهٔ 10:55')
    expect(markup).toContain('رفتن به معامله')
    expect(markup).toContain(`data-settled-link="${TRADE.id}"`)
    expect(line([TRADE], () => undefined, 'en')).toContain('From the trade of 10:55')
  })

  it('outside the day list, the time alone; with the trade on another day, nothing', () => {
    expect(line([TRADE], null)).not.toContain('data-settled-go')
    expect(line([TRADE], null)).toContain('از معاملهٔ 10:55')
    expect(line([{ ...TRADE, day: '2026-11-10' }], () => undefined)).toBe('')
  })
})

/**
 * **The plan's line says its trade's net** (UX-11 item 17, D-1065) — law 1: what the plan's ground shows, in words.
 * Nothing while the trade is open; the signed net once it closed whole; «••••» while that day's balance is hidden.
 * Red-proof, this file alone: the `Veiled` around the figure dropped (the veiled case red).
 */
describe('the plan’s line, once its trade closed', () => {
  const FULL = { ...TRADE, kind: 'TRADE' as const, account_id: id(9), profit_minor: null, loss_minor: null, commission_minor: -700, swap_minor: 0, amount_minor: null,
    entry_price_scaled: 415_000, stop_price_scaled: 414_000, volume_lots_hundredths: 100, mt5_ticket: null, mt5_position_ticket: 'POSITION:1' }
  const closed = (profit: number, loss: number) => ({ ...RESULT, kind: 'RESULT' as const, day: DAY, profit_minor: profit, loss_minor: loss, commission_minor: null,
    swap_minor: null, amount_minor: null, mt5_broker_time: null, occurred_at: at('16:04'), closed_volume_lots_hundredths: 100 })
  const hidden: DayRulesState = { accountId: id(9), status: 'ready', today: { day: DAY, balance_shown: false } as DayRulesToday, unveiled: false, revealed: new Set(), reveal: () => undefined, hide: () => undefined }
  const line = (settling: Lists, rules?: DayRulesState): string => {
    const tree = createElement(SettlementsContext, { value: { [TRADE.id]: settling as readonly Card[] } }, createElement(PlanTradeLine, { card: PLAN, currency: 'USD' }))
    return render(rules === undefined ? tree : createElement(DayRulesContext, { value: rules }, tree), [PLAN, FULL], () => undefined, 'en')
  }

  it('says nothing of money while the trade is open', () => {
    expect(line([])).toContain('Filled: the trade of 10:55')
    expect(line([])).not.toContain('data-plan-net')
  })

  it('says the net with its sign once the trade closed whole — a breakeven unsigned', () => {
    expect(line([closed(13_250, 0)])).toMatch(/data-plan-net[^>]*> · <span[^>]*>\+125\.50/)
    expect(line([closed(13_250, 0)]), 'in the account’s currency, as the trade’s own line').toContain('USD')
    expect(line([closed(0, 9_300)])).toContain('−100.00')
    const even = line([closed(700, 0)])
    expect(even).toContain('0.00')
    expect(even).not.toMatch(/[+−]0\.00/)
  })

  it('veils the figure while that day’s balance is hidden', () => {
    const markup = line([closed(13_250, 0)], hidden)
    expect(markup).toContain('data-plan-net')
    expect(markup).not.toContain('125.50')
    expect(markup).toContain('••••')
  })
})