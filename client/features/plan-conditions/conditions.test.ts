import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { PlanConditionEvent } from '../../../shared/schemas/plan-condition.ts'
import { localDateTime } from '../../../shared/time.ts'
import { LanguageContext, wordsFor } from '../../app/locale/useWords.ts'
import { ConditionLines } from './ConditionLines.tsx'
import { conditionLine, firedSince, latestCondition, stripCondition } from './lines.ts'
import { PLAN_CONDITIONS_WORDS } from './locale/index.ts'
import { ConditionSoundSection } from './ConditionSoundSection.tsx'
import { CONDITION_SOUND_STORAGE_KEY, pressedConditionSound, readConditionSound, writeConditionSound } from './sound.ts'

/**
 * **A plan's rule that fired, as he reads it** (SIG-A engine, D-860): one calm line each on the card, the latest alone on
 * the strip (scope-warden's cut), his clock, the level it was judged against at its own scale — and the sound off unless
 * he turns it on, never for what was already there. Red-proofs, each run against this file alone: the broker's minute
 * shown instead of his clock; the quote shown instead of the 1R level; the first rule on the strip instead of the
 * latest; a chime on the first read — each turned a case below red.
 */
const fa = wordsFor(PLAN_CONDITIONS_WORDS, 'fa')
const en = wordsFor(PLAN_CONDITIONS_WORDS, 'en')
const FIRED = Date.UTC(2026, 9, 6, 12, 15) / 1000 // the broker's 12:15 at +03:00: the instant 09:15 UTC
const hisClock = localDateTime('2026-10-06T09:15:00.000Z').slice(11, 16)

const INVALIDATED: PlanConditionEvent = {
  id: 'e0c1d2a3-0000-4000-8000-000000000001', account_id: '2f1a8e0e-a0d6-4ac3-b644-9d4e072fb803', card_id: 'p1a2b3c4-0000-4000-8000-000000000001',
  symbol: 'XAUUSD', side: 'LONG', condition: 'INVALIDATION', invalidation_kind: 'M5_CLOSE_BEYOND', fired_time: FIRED, bar_time: FIRED - 300,
  level_scaled: 4_151_000, price_scaled: 4_150_005, price_scale: 1000, broker_offset_minutes: 180, broker_day: '2026-10-06', detected_at: '2026-10-06T12:45:05+03:30', cancel_when: null,
}
const event = (over: Partial<PlanConditionEvent>): PlanConditionEvent => ({ ...INVALIDATED, ...over })

describe('a line', () => {
  it('his words for an M5 invalidation: the level at its scale, on his clock', () => {
    expect(conditionLine(INVALIDATED, fa)).toBe(`ابطال رخ داد: M5 زیر 4151.000 بست · ${hisClock}`)
    expect(conditionLine(event({ side: 'SHORT', price_scaled: 4_152_000 }), en)).toBe(`Invalidated: M5 closed above 4151.000 · ${hisClock}`)
  })

  it('a trade beyond, 1R at its level (not the quote that reached it), leg 2 by side, the exit', () => {
    expect(conditionLine(event({ invalidation_kind: 'TRADES_BEYOND' }), fa)).toBe(`ابطال رخ داد: معامله زیر 4151.000 · ${hisClock}`)
    expect(conditionLine(event({ condition: 'ONE_R', invalidation_kind: null, bar_time: null, level_scaled: 4_158_000, price_scaled: 4_158_325 }), fa)).toBe(`1R رسید: 4158.000 · ${hisClock}`)
    expect(conditionLine(event({ condition: 'LEG2', invalidation_kind: null, level_scaled: null, price_scaled: 4_155_155 }), fa)).toBe(`شرط لگ 2: سیگنال تازهٔ M5 خرید · ${hisClock}`)
    expect(conditionLine(event({ condition: 'EXIT_BY_TIME', invalidation_kind: null, bar_time: null, level_scaled: null, price_scaled: null }), fa)).toBe(`زمان خروج رسید: ${hisClock}`)
  })

  it('on the card: one line per rule, nothing to press', () => {
    const markup = renderToStaticMarkup(createElement(LanguageContext, { value: 'fa' }, createElement(ConditionLines, { events: [INVALIDATED, event({ id: 'e0c1d2a3-0000-4000-8000-000000000002', condition: 'EXIT_BY_TIME', invalidation_kind: null, bar_time: null, level_scaled: null, price_scaled: null })] })))
    expect(markup.match(/data-plan-condition=/g)).toHaveLength(2)
    expect(markup).not.toMatch(/<button|role="dialog"/)
    expect(renderToStaticMarkup(createElement(LanguageContext, { value: 'fa' }, createElement(ConditionLines, { events: [] })))).toBe('')
  })
})

describe('the strip', () => {
  const later = event({ id: 'e0c1d2a3-0000-4000-8000-000000000003', condition: 'EXIT_BY_TIME', invalidation_kind: null, bar_time: null, level_scaled: null, price_scaled: null, fired_time: FIRED + 3600 })

  it('says the latest rule alone; nothing when none has fired', () => {
    expect(latestCondition([later, INVALIDATED])).toBe(later)
    expect(stripCondition([INVALIDATED, later], fa)?.condition).toBe('EXIT_BY_TIME')
    expect(stripCondition([], fa)).toBeNull()
  })
})

describe('the sound', () => {
  const memory = (): Map<string, string> & { getItem: (key: string) => string | null; setItem: (key: string, value: string) => void } => {
    const store = new Map<string, string>()
    return Object.assign(store, { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value) } })
  }

  it('is off by default, and off when the browser will not say', () => {
    expect(readConditionSound(memory)).toBe('off')
    expect(readConditionSound(() => { throw new Error('blocked') })).toBe('off')
  })

  // DESK-NOTIFY-1B (D-1137): a voice's row — its name as the row's text, the speaker at its end; turning it on is the test.
  it('in Settings: «صدای شرط‌های پلن» as the row’s text, its speaker off by default, named the same', () => {
    const markup = renderToStaticMarkup(createElement(LanguageContext, { value: 'fa' }, createElement(ConditionSoundSection)))
    const speaker = /<button[^>]*data-voice="condition_sound"[^>]*>/.exec(markup)?.[0] ?? ''
    expect(markup).toContain(`>${fa.sound.title}</span>`)
    expect(speaker).toContain('aria-pressed="false"')
    expect(speaker).toContain(`aria-label="${fa.sound.title}"`)
    expect(markup).not.toContain('type="checkbox"')
  })

  it('a press flips it; turning it ON plays the tone once as the test, turning it off none', () => {
    const played: string[] = []
    const test = (): void => { played.push('tone') }
    expect(pressedConditionSound('off', test)).toBe('on')
    expect(played).toEqual(['tone'])
    expect(pressedConditionSound('on', test)).toBe('off')
    expect(played).toEqual(['tone'])
  })

  it('is kept when turned on, under its own key', () => {
    const store = memory()
    expect(writeConditionSound('on', () => store)).toBe(true)
    expect(store.getItem(CONDITION_SOUND_STORAGE_KEY)).toBe('on')
    expect(readConditionSound(() => store)).toBe('on')
  })

  it('never for what was there at the first read; only for a rule that fired after it', () => {
    expect(firedSince(null, [INVALIDATED])).toEqual([])
    expect(firedSince(new Set([INVALIDATED.id]), [INVALIDATED])).toEqual([])
    const next = event({ id: 'e0c1d2a3-0000-4000-8000-000000000004' })
    expect(firedSince(new Set([INVALIDATED.id]), [INVALIDATED, next])).toEqual([next])
  })
})
