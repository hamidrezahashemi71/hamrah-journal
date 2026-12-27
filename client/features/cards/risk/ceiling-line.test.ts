import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Ceiling } from '../../../../shared/live-guard/ceiling.ts'
import type { GuardStatus } from '../../../../shared/live-guard/status.ts'
import type { Language } from '../../../app/language.ts'
import { LanguageContext } from '../../../app/locale/useWords.ts'
import { ceilingRead, todaysCeiling, type CeilingRead } from '../../live-guard/index.ts'
import { CeilingLine } from './CeilingLine.tsx'

/**
 * **The ceiling's line under a new plan's lots** (SIZE-CEIL-1, D-1255; FARSI §187) — static markup (D-034): one line for every
 * state, never silence, nothing focusable; and what the page may read it from.
 */
const GOLD: Ceiling = { symbol: 'XAUUSD', state: 'SIZED', money_minor: 3_000, bp: 50, limit: 'FRAME', no_plan: null, unknown: null, week_r_hundredths: null }
const said = (over: Partial<Ceiling> = {}, losses = 0): CeilingRead => ({ said: true, ceiling: { ...GOLD, ...over }, losses })

const html = (read: CeilingRead, riskMinor: number | null = null, language: Language = 'fa'): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(CeilingLine, { read, riskMinor, currency: 'USD' })))
const text = (read: CeilingRead, riskMinor: number | null = null, language: Language = 'fa'): string => html(read, riskMinor, language).replaceAll(/<[^>]+>/g, '')

describe('the line', () => {
  it('names the ceiling, its percent and the limit that makes it so', () => {
    expect(text(said())).toBe('سقف: 30.00 USD (0.50%) — قاب نماد')
    expect(text(said(), null, 'en')).toBe('Ceiling: 30.00 USD (0.50%) — the symbol’s frame')
    expect((['SYMBOL_DAY', 'ACCOUNT_DAY', 'OPEN_RISK'] as const).map((limit) => text(said({ limit })).split(' — ')[1])).toEqual(['باقی‌ماندهٔ سقف روز نماد', 'باقی‌ماندهٔ سقف روز حساب', 'باقی‌ماندهٔ ریسک باز'])
    expect(html(said())).not.toMatch(/<button|tabindex/)
  })

  it('says when the lots on screen risk more — one cent is more, equal is not', () => {
    expect(text(said(), 3_001)).toContain('بیشتر از سقف')
    expect(text(said(), 3_000)).not.toContain('بیشتر از سقف')
    expect(text(said({ state: 'NO_PLAN', no_plan: 'DAY_STOP' }, 2), 3_001)).not.toContain('بیشتر از سقف')
  })

  it('says why there is no new plan, each figure isolated', () => {
    expect(text(said({ state: 'NO_PLAN', no_plan: 'BELOW_MIN', money_minor: -450, bp: -8, limit: 'ACCOUNT_DAY' }))).toContain('زیر کمترین ریسک پلن است: باقی‌ماندهٔ سقف روز حساب')
    expect(html(said({ state: 'NO_PLAN', no_plan: 'BELOW_MIN', money_minor: -450, bp: -8, limit: 'ACCOUNT_DAY' }))).toMatch(/<bdi dir="ltr">[-−]4\.50 USD<\/bdi>/)
    expect(text(said({ state: 'NO_PLAN', no_plan: 'DAY_STOP' }, 2))).toBe('پلن تازه نه — توقف روز (2 معاملهٔ زیان‌ده)')
    expect(html(said({ state: 'NO_PLAN', no_plan: 'WEEK_KILL', week_r_hundredths: -420 }))).toMatch(/پلن تازه نه — توقف هفتگی <bdi dir="ltr">XAUUSD<\/bdi> \(<bdi dir="ltr">[-−]4\.20R<\/bdi>\)/)
  })

  it('says why it is not known, for every reason, in both languages', () => {
    expect(text(said({ state: 'UNKNOWN', money_minor: null, bp: null, limit: null, unknown: 'NO_FRAME' }))).toBe('سقف معلوم نیست — برای این نماد «ریسک هر نماد» تنظیم نشده است')
    const reads: CeilingRead[] = [
      ...(['NO_READ', 'NO_FRAME', 'CLOSE_WITHOUT_CARD', 'OPEN_RISK_UNKNOWN'] as const).map((unknown) => said({ state: 'UNKNOWN', money_minor: null, bp: null, limit: null, unknown })),
      ...(['NOT_TODAY', 'NOT_READ', 'NOT_WATCHING', 'ABSENT'] as const).map((why): CeilingRead => ({ said: false, why })),
    ]
    for (const language of ['fa', 'en'] as const) {
      const lines = reads.map((read) => text(read, 9_999, language))
      expect(new Set(lines).size).toBe(8)
      for (const line of lines) expect(line).toMatch(language === 'fa' ? /^سقف معلوم نیست — ./ : /^Ceiling not known — ./)
    }
  })
})

describe('what the page reads it from', () => {
  const watching = { state: 'watching', account_id: 'mine', ceilings: { day_losses: [{}, {}], closes_without_card: 0, day_stop_at: null, symbols: [GOLD] } } as unknown as GuardStatus

  it('the guard’s own figure for the symbol, with the day’s losing trades counted', () => {
    expect(ceilingRead(watching, 'mine', 'XAUUSD')).toEqual({ said: true, ceiling: GOLD, losses: 2 })
  })

  it('or why there is none: not answered, another account, no ceilings in the status, a symbol it does not name, not today', () => {
    expect(ceilingRead(null, 'mine', 'XAUUSD')).toEqual({ said: false, why: 'NOT_READ' })
    expect(ceilingRead(watching, 'other', 'XAUUSD')).toEqual({ said: false, why: 'NOT_WATCHING' })
    expect(ceilingRead({ ...watching, ceilings: undefined } as unknown as GuardStatus, 'mine', 'XAUUSD')).toEqual({ said: false, why: 'ABSENT' })
    expect(ceilingRead(watching, 'mine', 'SPX500')).toEqual({ said: false, why: 'ABSENT' })
    expect(todaysCeiling(null, 'mine', 'XAUUSD')).toEqual({ said: false, why: 'NOT_TODAY' })
  })
})
