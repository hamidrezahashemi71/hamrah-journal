import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { DayPause } from '../../../shared/schemas/day-pause.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { DayPausesGiven, OpenedInPauseLine } from './DayPauses.tsx'

/**
 * **«در مکث باز شد»** (PAUSE-1 §2.8, ruled; D-1125) — static markup (D-034): one quiet line on a #trade opened by hand (linked to
 * no plan) inside one of its account's pauses; nothing for a plan's order that filled during a pause, for one opened outside, or
 * for another account's pause. Its open instant carries his offset and is compared by instants (`openedDuringPause`).
 *
 * Red-proofs, each against this file alone: the plan's link not read (a linked trade wears it); the line said in English in
 * Farsi; the other account's pause counted.
 */
const ACCOUNT = '00000000-0000-4000-8000-000000000002'
const PAUSE: DayPause = {
  id: '00000000-0000-4000-8000-000000000001', account_id: ACCOUNT, broker_day: '2026-12-02', paused_at: '2026-12-02T12:00:00.000Z',
  span: 'TIMED', ends_at: '2026-12-02T12:30:00.000Z', ended_at: null, ended_by: null,
}
const trade = (occurred_at: string, from_plan_card_id: string | null = null, account_id = ACCOUNT) => ({ account_id, occurred_at, from_plan_card_id })
const draw = (card: ReturnType<typeof trade>, pauses: readonly DayPause[] = [PAUSE], language: 'fa' | 'en' = 'fa'): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(DayPausesGiven, { pauses, children: createElement(OpenedInPauseLine, { card }) })))

describe('«در مکث باز شد»', () => {
  it('is worn by a hand trade opened inside a pause — its instant with his offset', () => {
    expect(draw(trade('2026-12-02T15:40:00+03:30'))).toMatch(/^<p class="[^"]*" data-opened-in-pause="true">در مکث باز شد<\/p>$/)
    expect(draw(trade('2026-12-02T15:40:00+03:30'), [PAUSE], 'en')).toContain('>opened during a pause</p>')
  })

  it('is not worn by a plan’s order that filled in it, by a trade opened at its end, or under another account’s pause', () => {
    expect(draw(trade('2026-12-02T15:40:00+03:30', '00000000-0000-4000-8000-000000000009'))).toBe('')
    expect(draw(trade('2026-12-02T16:00:00+03:30'))).toBe('') // 12:30Z: its end — half-open
    expect(draw(trade('2026-12-02T15:29:59+03:30'))).toBe('') // a second before it began
    expect(draw(trade('2026-12-02T15:40:00+03:30', null, '00000000-0000-4000-8000-000000000003'))).toBe('')
    expect(draw(trade('2026-12-02T15:40:00+03:30'), [])).toBe('')
  })
})
