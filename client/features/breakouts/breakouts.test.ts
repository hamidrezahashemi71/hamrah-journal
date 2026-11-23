import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { NO_FIGURES, type BreakoutSnapshot } from '../../../shared/schemas/breakout.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { LanguageContext, wordsFor } from '../../app/locale/useWords.ts'
import buttonStyles from '../../design/Button.module.css'
import { DayCardsContext } from '../cards/dayCards.ts'
import { clockTime } from '../cards/time.ts'
import { AutoLinkLine } from './AutoLinkLine.tsx'
import { BreakoutLine } from './BreakoutLine.tsx'
import { BreakoutsContext, byCard } from './breakouts.ts'
import { breakoutLine, outcomeText } from './line.ts'
import { BREAKOUT_WORDS } from './locale/index.ts'
import { OutcomeBadge } from './OutcomeBadge.tsx'

/**
 * **A breakout snapshot as he reads it** (BRK-1, D-873): the brief's one line — the parts it can say, in its order, a part
 * it cannot left out and never a zero — «نامعلوم» when it can say none, nothing at all while pending; no control on it.
 * And the automatic link's line, only while the link is still the journal's own.
 */
const fa = wordsFor(BREAKOUT_WORDS, 'fa')
const en = wordsFor(BREAKOUT_WORDS, 'en')
const PLAN = 'p1a2b3c4-0000-4000-8000-000000000001'
const ANALYSIS = 'a1a2b3c4-0000-4000-8000-000000000001'
const FULL: BreakoutSnapshot = {
  card_id: PLAN, account_id: '2f1a8e0e-a0d6-4ac3-b644-9d4e072fb803', as_of: '2026-11-01T12:00:00+03:30', price_scale: 1000, auto_analysis_card_id: ANALYSIS,
  ...NO_FIGURES, brk_level_scaled: 4_143_885, brk_level_source: 'PLAN_ENTRY', brk_touch_count: 3, brk_compression_bp: 6299, brk_overlap_bp: 4000, brk_approach: 'CHANNEL',
  brk_bar_body_bp: 6000, brk_bar_size_bp: 9000, brk_room_r_hundredths: 240, brk_session: 'LONDON', brk_news_minutes: -45, brk_atr_scaled: 4095,
  brk_computed_at: '2026-11-01T12:00:05+03:30', brk_outcome: null, brk_outcome_at: null, brk_mfe_r_hundredths: null, brk_atr_at_stamp_scaled: null,
}
const snapshot = (over: Partial<BreakoutSnapshot>): BreakoutSnapshot => ({ ...FULL, ...over })

describe('the line', () => {
  it('says the brief\'s parts in its order, Latin figures, the ratio truncated as stored', () => {
    expect(breakoutLine(FULL, fa)).toBe('بریک‌اوت: فشردگی 0.62 · 3 تاچ · کانال · جا 2.40R · لندن · خبر 45 دقیقهٔ دیگر')
    expect(breakoutLine(FULL, en)).toBe('Breakout: compression 0.62 · 3 touches · channel · room 2.40R · London · news in 45 min')
  })

  it('leaves out what it could not derive — never a zero for it — and says «نامعلوم» when it can say nothing', () => {
    expect(breakoutLine(snapshot({ brk_touch_count: null, brk_room_r_hundredths: null, brk_news_minutes: null }), fa)).toBe('بریک‌اوت: فشردگی 0.62 · کانال · لندن')
    expect(breakoutLine(snapshot({ ...NO_FIGURES, price_scale: null }), fa)).toBe('بریک‌اوت: نامعلوم')
    expect(breakoutLine(snapshot({ ...NO_FIGURES, brk_touch_count: 0 }), en)).toBe('Breakout: 0 touches')
  })

  it('says nothing while the snapshot is pending, or for a card with none', () => {
    expect(breakoutLine(snapshot({ ...NO_FIGURES, price_scale: null, brk_computed_at: null }), fa)).toBeNull()
    expect(breakoutLine(null, fa)).toBeNull()
  })

  it('names a release ahead, one passed, and one at the moment', () => {
    expect(breakoutLine(snapshot({ ...NO_FIGURES, brk_news_minutes: 20 }), fa)).toBe('بریک‌اوت: خبر 20 دقیقه پیش')
    expect(breakoutLine(snapshot({ ...NO_FIGURES, brk_news_minutes: 0 }), en)).toBe('Breakout: news now')
  })

  it('names an approach that is neither spike nor channel his way (§104 Q1)', () => {
    expect(breakoutLine(snapshot({ ...NO_FIGURES, brk_approach: 'NONE' }), fa)).toBe('بریک‌اوت: بدون رویکرد')
  })
})

const inDay = (snapshots: readonly BreakoutSnapshot[], cards: readonly Pick<Card, 'id' | 'occurred_at'>[], child: ReactNode): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: 'fa' },
    createElement(DayCardsContext, { value: cards as Card[] }, createElement(BreakoutsContext, { value: byCard(snapshots) }, child))))

describe('on the card', () => {
  it('is one paragraph and no control', () => {
    const markup = inDay([FULL], [], createElement(BreakoutLine, { cardId: PLAN }))
    expect(markup).toContain('data-breakout-line')
    expect(markup).toContain('بریک‌اوت: فشردگی 0.62')
    expect(markup).not.toMatch(/<button|<input|<select/)
    expect(inDay([], [], createElement(BreakoutLine, { cardId: PLAN }))).toBe('')
  })

  it('offers the undo only while the link is the one the journal made', () => {
    const analysis = { id: ANALYSIS, occurred_at: '2026-11-01T11:20:00+03:30' }
    const auto = inDay([FULL], [analysis], createElement(AutoLinkLine, { card: { id: PLAN, analysis_card_id: ANALYSIS, attached_to_card_id: null } }))
    expect(auto).toContain(`پیوند خودکار به تحلیل ساعت ${clockTime(analysis.occurred_at)}`)
    expect(auto).toContain('data-auto-link-undo')
    // Quiet (UX-11 item 12, D-1081): the same «برداشتن», a ghost press in the line's own type — no box of its own.
    const undo = /<button[^>]*data-auto-link-undo[^>]*>([^<]*)<\/button>/.exec(auto)
    expect(undo?.[1]).toBe('برداشتن')
    for (const name of ['ghost', 'line'] as const) expect(undo?.[0]).toContain(buttonStyles[name])
    expect(undo?.[0]).not.toContain(buttonStyles.sm)
    expect(inDay([FULL], [analysis], createElement(AutoLinkLine, { card: { id: PLAN, analysis_card_id: null, attached_to_card_id: null } }))).toBe('') // after his undo
    expect(inDay([FULL], [analysis], createElement(AutoLinkLine, { card: { id: PLAN, analysis_card_id: 'b1a2b3c4-0000-4000-8000-000000000001', attached_to_card_id: null } }))).toBe('') // he chose another
    expect(inDay([snapshot({ auto_analysis_card_id: null })], [analysis], createElement(AutoLinkLine, { card: { id: PLAN, analysis_card_id: ANALYSIS, attached_to_card_id: null } }))).toBe('') // his own
    // LIVE-1 AMENDMENT A: he drew the plan under that analysis himself — the link is his («دستی»), no longer the journal's.
    expect(inDay([FULL], [analysis], createElement(AutoLinkLine, { card: { id: PLAN, analysis_card_id: ANALYSIS, attached_to_card_id: ANALYSIS } }))).toBe('')
  })
})

describe('the outcome badge (BRK-2, D-876)', () => {
  const stamped = (brk_outcome: NonNullable<BreakoutSnapshot['brk_outcome']>, mfe: number | null): BreakoutSnapshot =>
    snapshot({ brk_outcome, brk_outcome_at: '2026-11-02T00:30:00+03:30', brk_mfe_r_hundredths: mfe, brk_atr_at_stamp_scaled: 4844 })

  it('says nothing until the plan is stamped', () => {
    expect(outcomeText(FULL, fa)).toBeNull()
    expect(outcomeText(null, fa)).toBeNull()
  })

  it.each([
    ['FOLLOWED', 235, 'ادامه داد · حداکثر 2.35R', 'followed through · max 2.35R'],
    ['STOPPED', 40, 'ادامه نداد · حداکثر 0.40R', 'did not follow through · max 0.40R'],
    ['FAILED', 0, 'شکست کاذب · حداکثر 0.00R', 'false break · max 0.00R'],
    ['NO_TRIGGER', null, 'فعال نشد', 'not triggered'],
  ] as const)('says %s with its best move, Latin, to hundredths — none when it never triggered', (outcome, mfe, farsi, english) => {
    expect(outcomeText(stamped(outcome, mfe), fa)).toBe(farsi)
    expect(outcomeText(stamped(outcome, mfe), en)).toBe(english)
  })

  it('is one quiet tag on the card, no control — and nothing before the stamp', () => {
    const markup = inDay([stamped('FOLLOWED', 235)], [], createElement(OutcomeBadge, { cardId: PLAN }))
    expect(markup).toContain('data-breakout-outcome="FOLLOWED"')
    expect(markup).toContain('ادامه داد · حداکثر 2.35R')
    expect(markup).not.toMatch(/<button|<input|<select/)
    expect(inDay([FULL], [], createElement(OutcomeBadge, { cardId: PLAN }))).toBe('')
  })
})
