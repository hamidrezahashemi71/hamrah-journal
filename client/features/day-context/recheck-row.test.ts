import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { DayContextValue, RecheckAnswer, RecheckRefusal } from '../../../shared/schemas/day-context.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { recheckAccept, RecheckRow, type RecheckState } from './RecheckRow.tsx'

/**
 * **«بررسی دوبارهٔ ساختار»'s row, as markup** (UX-10B item 8, D-1019; no DOM layer here, D-034): nothing until he presses;
 * the reading said as a description and never a forecast; «پذیرفتن» only where it would change the call; and every reason
 * it gave no reading in words.
 */
const noop = (): void => undefined
const READ: RecheckAnswer = { ok: true, symbol: 'XAUUSD', label: 'UP', ratio_bp: 7_712, move_atr_hundredths: 1_190, m5_bars: 102, through: '14:00', measured_at: '2026-11-18T14:02:30+03:30' }
const shown = (answer: RecheckAnswer, changed = false): RecheckState => ({ phase: 'shown', answer, changed })

const row = (state: RecheckState, current: DayContextValue | null = null, language: 'en' | 'fa' = 'en', editable = true): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(RecheckRow, { state, current, editable, saving: false, onAccept: noop, onClose: noop })))

describe('the re-check’s row', () => {
  it('is not drawn until he asks', () => {
    expect(row({ phase: 'idle' })).toBe('')
  })

  it('says it is measuring', () => {
    expect(row({ phase: 'measuring' })).toContain('data-context-recheck="measuring"')
  })

  it('says the reading, its bars and how far they reach — as a description, never a forecast', () => {
    const html = row(shown(READ))
    for (const part of ['102 closed M5 bars', '14:00', 'trend up', '(XAUUSD · 0.77 · 11.9 ATR)', 'not a forecast']) expect(html).toContain(part)
    expect(row(shown(READ), null, 'fa')).toContain('وصف جلسه تا اینجا، نه پیش‌بینی')
  })

  it('offers «پذیرفتن» only where it would change the call', () => {
    expect(row(shown(READ), 'DOWN')).toContain('data-context-recheck-accept')
    expect(row(shown(READ), 'UP')).not.toContain('data-context-recheck-accept')
    expect(row(shown(READ), 'DOWN', 'en', false)).not.toContain('data-context-recheck-accept')
  })

  it('under 60 bars says it cannot say, and offers nothing', () => {
    const html = row(shown({ ...READ, label: null, ratio_bp: null, move_atr_hundredths: null, m5_bars: 40 }))
    expect(html).toContain('fewer than 60 M5 bars')
    expect(html).not.toContain('data-context-recheck-accept')
    expect(recheckAccept({ ...READ, label: null }, null, true)).toBeNull()
  })

  it('says when an adoption found a newer reading', () => {
    expect(row(shown(READ, true))).toContain('data-context-recheck-changed')
    expect(row(shown(READ))).not.toContain('data-context-recheck-changed')
  })

  it.each<RecheckRefusal>(['SIM', 'NOT_WATCHED', 'NOT_TODAY', 'NO_CLOCK', 'NO_PROPOSAL', 'NO_SYMBOL', 'NO_BARS', 'OLD_CONNECTOR'])('says why it gave no reading: %s', (reason) => {
    const html = row(shown({ ok: false, reason }), null, 'fa')
    expect(html).toContain(`data-context-recheck="${reason}"`)
    expect(html.replace(/<[^>]+>/g, '').trim().length).toBeGreaterThan('بستن'.length)
    expect(html).not.toContain('data-context-recheck-accept')
  })
})
