import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { PlanBuildFacts } from '../../../shared/plan-build/facts.ts'
import type { PrepCardView } from '../../../shared/prep/view.ts'
import type { Language } from '../../app/language.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { wordsFor } from '../../app/locale/words.ts'
import { PREP_WORDS } from './locale/index.ts'
import { clockOf, crossLine, planBodyOf, recordLine, sideLine } from './panel.ts'
import { PrepPanel } from './PrepPanel.tsx'

/**
 * **Under the prep card** (PREP-1, D-940 … D-942; no DOM layer here, D-034 — pure lines and static markup): SIG-A's row
 * or that it has none, the warning only when the two readings differ, whose trend the buttons follow, one button per
 * level with its side, «تأیید پرپ» until pressed and no second fact under it (SMB7-C, S2); and a level's plan text by
 * its play (R1).
 *
 * Red-proof, against this file alone: `crossLine` returning the warning on `agree` — "says nothing when they agree" red.
 */
const html = (element: ReactElement, language: Language = 'fa'): string => renderToStaticMarkup(createElement(LanguageContext, { value: language }, element))
const fa = wordsFor(PREP_WORDS, 'fa')
const en = wordsFor(PREP_WORDS, 'en')

const VIEW: PrepCardView = {
  run_id: '11111111-1111-4111-8111-111111111111', symbol: 'XAUUSD', broker_day: '2026-11-09', price_scale: 100, label: 'RANGE', ratio_bp: 4257,
  move_atr_hundredths: 801, record: { label: 'RANGE', ratio_bp: 4290, move_atr_hundredths: 805 }, cross: { state: 'agree' },
  trend: { trend: 'RANGE', from: 'PROPOSAL' },
  levels: [
    { kind: 'PDH', price_scaled: 410_705, touches_48h: 2, side: 'SHORT' }, { kind: 'PDL', price_scaled: 402_589, touches_48h: 0, side: 'LONG' },
    { kind: 'OR-H', price_scaled: 413_419, touches_48h: 2, side: 'SHORT' }, { kind: 'OR-L', price_scaled: 405_382, touches_48h: 1, side: 'LONG' },
  ],
  confirmed_at: null,
}

describe('the panel’s lines', () => {
  it('reads SIG-A’s row in its own figures, or says it has none yet', () => {
    expect(recordLine(VIEW, fa)).toBe('SIG-A: رنج · 0.43 · 8.1 ATR')
    expect(recordLine({ ...VIEW, record: null }, fa)).toBe('SIG-A: هنوز خوانشی از امروز ندارد')
    expect(recordLine({ ...VIEW, record: { label: 'UNKNOWN', ratio_bp: null, move_atr_hundredths: null } }, en)).toBe('SIG-A: no reading of this day yet')
  })

  it('says nothing when they agree, and the spec’s sentence with the gap when they differ', () => {
    expect(crossLine(VIEW, fa)).toBeNull()
    expect(crossLine({ ...VIEW, cross: { state: 'differ', delta_bp: 230, labels_differ: false } }, fa)).toBe('اختلاف محاسبه با اندیکاتور — یکی خطا دارد (نسبت 0.0230 فاصله)')
    expect(crossLine({ ...VIEW, cross: { state: 'differ', delta_bp: 0, labels_differ: true } }, fa)).toBe('اختلاف محاسبه با اندیکاتور — یکی خطا دارد')
  })

  it('names whose trend the buttons follow, and the time of his press', () => {
    expect(sideLine(VIEW, fa)).toBe('سمت پلن‌ها: رنج (پیشنهاد SIG-A)')
    expect(clockOf('2026-11-09T10:02:41+03:30')).toBe('10:02')
  })
})

/**
 * UX-8 A1 (D-977): the approximate figures in the TEXT, in the block's shape — PDH 4107.05, ATR5 4.27, ATR1 1.62.
 * Red-proof, this file alone: the old `planBodyOf` (the rules as words, no figure) — every line below was red.
 */
describe('a prep level’s plan text (R1; UX-8 A1)', () => {
  const LEVELS = [{ kind: 'PDH', scaled: 410_705 }, { kind: 'PDL', scaled: 402_589 }, { kind: 'OR-H', scaled: 413_419 }, { kind: 'OR-L', scaled: 405_382 }] as const
  const facts = (play: 'PLAY_1' | 'PLAY_2', structural: number | null, direction: 'LONG' | 'SHORT' = 'SHORT', close: number | null = null): PlanBuildFacts => ({
    symbol: 'XAUUSD', price_scale: 100, direction, atr_scaled: null, entry: { source: 'PREV_DAY_HIGH', scaled: 410_705, low: 410_705, high: 410_705 },
    refused_figure: null, candidates: [], proposal: null, chosen_grade: null, trigger: null, analysis_card_id: null,
    after_trigger: { kind: 'PDH', touches_48h: 2, play, atr1_scaled: 162, atr5_scaled: 427, structural_scaled: structural, levels: [...LEVELS], close_scaled: close },
  })

  it('a trend day: ≈ entry at the level, ≈ stop by ATR5 with the rule the real one follows, ≈ 2R, and the measured move', () => {
    expect(planBodyOf(facts('PLAY_1', 397_268), fa).split('\n')).toEqual([
      'PDH 4107.05 ×2 — پرپ خودکار 09:30',
      'ورود ≈ 4107.05 — لیمیت روی لبهٔ کندل Key، بعد از تریگر',
      'استاپ ≈ 4111.32 (لبه + 1.0×ATR5 4.27) — قطعی: کندل قبل از Signal + 1.0×ATR1 (1.62)',
      'تارگت ≈ ورود − 2R → 4098.51',
      'تارگت ساختاری: 3972.68 (MM)',
    ])
  })

  it('a range day: PLAY-2’s entry, the stop beyond the edge by ATR5, ≈ 2R, and the pair’s opposite edge', () => {
    expect(planBodyOf(facts('PLAY_2', null), fa).split('\n')).toEqual([
      'PDH 4107.05 ×2 — پرپ خودکار 09:30',
      'ورود ≈ 4107.05 — تاچ دوم + کندل برگشتی، بعد از تریگر',
      'استاپ ≈ 4111.32 (لبه + 1.0×ATR5 4.27)',
      'تارگت ≈ ورود − 2R → 4098.51',
      'تارگت ساختاری: 4025.89 (لبهٔ مقابل PDL)',
    ])
  })

  it('a long the other way round, and a trend-day level behind the 09:30 close says what a return to it means (A4)', () => {
    const lines = planBodyOf(facts('PLAY_1', null, 'LONG', 412_000), fa).split('\n')
    expect(lines.slice(1, 4)).toEqual([
      'ورود ≈ 4107.05 — لیمیت روی لبهٔ کندل Key، بعد از تریگر',
      'استاپ ≈ 4102.78 (لبه − 1.0×ATR5 4.27) — قطعی: کندل قبل از Signal − 1.0×ATR1 (1.62)',
      'تارگت ≈ ورود + 2R → 4115.59',
    ])
    expect(lines.at(-1)).toBe('اگر قیمت به این‌جا برگردد ساختار صعودی باطل است — PLAY-2')
    expect(planBodyOf(facts('PLAY_1', null, 'LONG', 406_000), fa)).not.toContain('باطل')
  })
})

describe('the panel as markup', () => {
  const panel = (view: PrepCardView, planForm = true): string =>
    html(createElement(PrepPanel, { cardId: '22222222-2222-4222-8222-222222222222', accountId: '33333333-3333-4333-8333-333333333333', view, instruments: [], onPlan: planForm ? () => undefined : undefined }))

  it('draws one button per level with its side, «تأیید پرپ», and no warning while they agree', () => {
    const markup = panel(VIEW)
    for (const kind of ['PDH', 'PDL', 'OR-H', 'OR-L']) expect(markup).toContain(`data-prep-level="${kind}"`)
    expect(markup.match(/data-plan-build="prep-/g)?.length).toBe(4)
    // The kind by its name, no «#» (UX-11 item 5, D-1040).
    expect(markup.match(/پلن فروش/g)?.length).toBe(2)
    expect(markup.match(/پلن خرید/g)?.length).toBe(2)
    expect(markup).not.toContain('#plan')
    expect(markup).toContain('data-prep-confirm')
    expect(markup).not.toContain('data-prep-differ')
    expect(markup).not.toContain('<dialog')
  })

  it('shows the warning when they differ, the press’s time once pressed, and no buttons where no plan form can open', () => {
    const markup = panel({ ...VIEW, cross: { state: 'differ', delta_bp: 230, labels_differ: false }, confirmed_at: '2026-11-09T10:02:41+03:30' }, false)
    expect(markup).toContain('data-prep-differ')
    expect(markup).toContain('پرپ ساعت 10:02 تأیید شد')
    expect(markup).not.toContain('data-prep-confirm')
    // SMB7-C (S2): no second fact under the card — «پرپ انجام شد» is the day's routine row.
    expect(markup).not.toContain('data-prep-fact')
    expect(markup).not.toContain('data-plan-build=')
  })
})
