import { describe, expect, it } from 'vitest'

import en from '../ai-chat/locale/en.ts'
import fa from './locale/fa.ts'
import words from './locale/en.ts'
import { factorOf } from './settings/factor.ts'
import { clockOfMinute, entryFarText, rulesLines, sourceText, type Namer } from './sourceText.ts'

/**
 * **The words beside a built plan's figures, and its «قواعد اجرا»** (PLAN-3, P1, P2, D-838) — Latin digits at the
 * instrument's decimals, a level named as the morning card names it, «دستی» for a figure he typed over.
 *
 * Red-proof, against this file alone: `rulesLines` reading the 1R price as `entry + (entry − stop)` with the sides
 * swapped turned the SHORT case red.
 */
const NAMER: Namer = { words, zone: { ...en.morning.sources, ...words.prepLevel } }

describe('sourceText', () => {
  it('names each source the way the brief writes it', () => {
    expect(sourceText({ from: 'LEVEL', source: 'PREV_DAY_HIGH' }, NAMER)).toBe('from Yesterday’s high')
    expect(sourceText({ from: 'LEVEL', source: 'PACK_BAR' }, NAMER)).toBe('from the price pack (H1)')
    expect(sourceText({ from: 'STOP', k_hundredths: 150, family: 'BLSH' }, NAMER)).toBe('zone edge + ATR×1.50 (BLSH)')
    expect(sourceText({ from: 'TARGET', target: { rule: 'NEXT_LEVEL', source: 'SESSION_LOW', scaled: 1 }, level: 'PREV_DAY_HIGH' }, NAMER)).toBe(`next level: ${en.morning.sources.SESSION_LOW}`)
    expect(sourceText({ from: 'TARGET', target: { rule: 'MEASURED_MOVE', from: 'SESSION_HIGH', from_scaled: 1, scaled: 2 }, level: 'PREV_DAY_HIGH' }, NAMER))
      .toBe(`measured move 1× (${en.morning.sources.SESSION_HIGH} → Yesterday’s high)`)
    expect(sourceText({ from: 'PANEL' }, NAMER)).toBe('panel')
    expect(sourceText({ from: 'RULE', reason: 'NEWS' }, NAMER)).toBe('rule: near news')
    expect(sourceText({ from: 'MANUAL' }, NAMER)).toBe('manual')
    // A prep plan's entry on the opening range (PREP-1, §115).
    expect(sourceText({ from: 'LEVEL', source: 'OR_HIGH' }, NAMER)).toBe('from OR high (01:00–09:30)')
  })

  it('says «دستی» in Farsi, with its figures Latin', () => {
    expect(sourceText({ from: 'MANUAL' }, { words: fa, zone: NAMER.zone })).toBe('دستی')
    expect(entryFarText({ atr_multiple_hundredths: 140 }, fa)).toBe('ورود دور از سطح پلن (1.40×ATR)')
  })
})

describe('rulesLines — «قواعد اجرا», read-only', () => {
  const PLAN = {
    direction: 'SHORT' as const, entry_price_scaled: 417_660, stop_price_scaled: 417_810,
    invalidation_kind: 'M5_CLOSE_BEYOND' as const, invalidation_level_scaled: 417_660, at_1r_action: 'BREAKEVEN' as const, leg2_condition: 'NONE' as const, exit_by_minute: 1_170,
  }

  it('says each rule with its price at the symbol’s decimals, 1R from the card’s own entry and stop', () => {
    expect(rulesLines(PLAN, 100, words)).toEqual([
      'Invalidation: an M5 close above 4176.60', 'At 1R (4175.10): break-even', 'Leg 2: none', 'Out by 19:30',
    ])
    expect(rulesLines({ ...PLAN, direction: 'LONG', stop_price_scaled: 417_510, invalidation_kind: 'TRADES_BEYOND', at_1r_action: 'PARTIAL_BREAKEVEN' }, 100, words).slice(0, 2))
      .toEqual(['Invalidation: a trade below 4176.60', 'At 1R (4178.10): partial + break-even'])
  })

  it('has no line for a rule the plan does not have — and none at all for a typed plan', () => {
    const none = { direction: 'LONG' as const, entry_price_scaled: null, stop_price_scaled: null, invalidation_kind: null, invalidation_level_scaled: null, at_1r_action: null, leg2_condition: null, exit_by_minute: null }
    expect(rulesLines(none, 100, words)).toEqual([])
    expect(rulesLines({ ...none, at_1r_action: 'BREAKEVEN' }, 100, words)).toEqual([]) // no 1R without an entry and a stop
  })

  it('writes his minute of the day as HH:MM', () => {
    expect([clockOfMinute(0), clockOfMinute(570), clockOfMinute(1_439)]).toEqual(['00:00', '09:30', '23:59'])
  })
})

describe('factorOf — «قواعد پلن»’s boxes', () => {
  it('reads 0.10 … 5.00 in whole hundredths, and nothing else', () => {
    expect([factorOf('1'), factorOf('1.5'), factorOf(' 0.10 '), factorOf('5.00')]).toEqual([100, 150, 10, 500])
    for (const text of ['0.09', '5.01', '1.505', '-1', 'abc', '', '۱.۵']) expect(factorOf(text)).toBeNull()
  })
})
