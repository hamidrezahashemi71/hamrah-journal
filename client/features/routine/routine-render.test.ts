import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { PrepCardView } from '../../../shared/prep/view.ts'
import type { DayContext, DayContextsView } from '../../../shared/schemas/day-context.ts'
import type { ContextProposalRow } from '../../../shared/schemas/signal.ts'
import { ROOT } from '../../../shared/source-files.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { wordsFor } from '../../app/locale/words.ts'
import buttonStyles from '../../design/Button.module.css'
import { OWN_KEYS_ATTRIBUTE } from '../cards/keymap.ts'
import { PREP_WORDS } from '../prep/locale/index.ts'
import { accountLineOf, challengeLine, deadlineText, doneText, newsTextOf, planCount } from './lines.ts'
import { ROUTINE_WORDS } from './locale/index.ts'
import { BeforeChartStep, RoutineFrame, RoutineOffer, ScenariosStep, StructureStep } from './RoutineSteps.tsx'
import { challengeFromOf, identityOf } from './settings/IdentityBlock.tsx'
import { dayStructureOf, proposedOf, structureScreen } from './structure.ts'

/**
 * **«آیین پیش‌بازار» as markup** (SMB7-C; no DOM layer here, D-034): the offer row and no step behind it; one step per
 * screen, answering its own keys; an empty identity an invitation, never a block; the structure step read from the
 * prep card, and S1's fallback slides without one; the No-Trade line prefilled; and every line the steps and «آمار»
 * say. **Never a dialog** (S5): no file of the feature draws one.
 *
 * Red-proofs, against this file alone: `BeforeChartStep` drawing nothing but the invitation while the sentence is empty
 * (no «دیدم») — "an empty identity invites" failed; the structure step back on the alphabetically first prep card
 * (DAY-SYMBOLS-1, D-1220).
 */
const html = (element: ReactElement): string => renderToStaticMarkup(createElement(LanguageContext, { value: 'fa' }, element))
const fa = wordsFor(ROUTINE_WORDS, 'fa')
const prepFa = wordsFor(PREP_WORDS, 'fa')
const noop = (): void => undefined

const PREP: PrepCardView = {
  run_id: '11111111-1111-4111-8111-111111111111', symbol: 'XAUUSD', broker_day: '2026-11-10', price_scale: 100, label: 'UP', ratio_bp: 7100, move_atr_hundredths: 410,
  record: { label: 'UP', ratio_bp: 7090, move_atr_hundredths: 405 }, cross: { state: 'agree' }, trend: { trend: 'UP', from: 'PROPOSAL' }, levels: [], confirmed_at: null,
}
const PROPOSAL: ContextProposalRow = {
  id: '22222222-2222-4222-8222-222222222222', account_id: '33333333-3333-4333-8333-333333333333', broker_day: '2026-11-10', symbol: 'XAUUSD', label: 'RANGE',
  ratio_bp: 2100, move_atr_hundredths: 150, m5_bars: 102, computed_at: '2026-11-10T09:30:00+03:30',
}

describe('the offer and the frame', () => {
  it('offers the routine as one row — «شروع آیین» and «تا 10:30 بروکر» — with no step drawn behind it', () => {
    const markup = html(createElement(RoutineOffer, { words: fa, deadline: deadlineText(fa), resumable: false, weight: 'CUE', onStart: noop }))
    expect(markup).toContain('data-routine="offer"')
    expect(markup).toContain('شروع آیین')
    expect(markup).toContain('تا 10:30 بروکر')
    expect(markup).not.toContain('data-routine="flow"')
    expect(html(createElement(RoutineOffer, { words: fa, deadline: '', resumable: true, weight: 'CUE', onStart: noop }))).toContain('ادامهٔ آیین')
  })

  // UX-11 item 20 (D-1081): before its 10:30 the one cue — a secondary button; after it, the press a ghost in the line's own type.
  it('weighs the offer: a secondary button before its time, a quiet ghost press in the line’s type after it', () => {
    const cue = html(createElement(RoutineOffer, { words: fa, deadline: deadlineText(fa), resumable: false, weight: 'CUE', onStart: noop }))
    const quiet = html(createElement(RoutineOffer, { words: fa, deadline: deadlineText(fa), resumable: false, weight: 'QUIET', onStart: noop }))
    expect(cue).toContain('data-routine-weight="cue"')
    expect(quiet).toContain('data-routine-weight="quiet"')
    for (const name of ['secondary', 'sm', 'ghost', 'line'] as const) expect(buttonStyles[name], name).toMatch(/\w/)
    const press = (markup: string): string => /<button[^>]*data-routine-start[^>]*>/.exec(markup)?.[0] ?? ''
    expect(press(cue)).toContain(buttonStyles.secondary)
    expect(press(cue)).toContain(buttonStyles.sm)
    expect(press(quiet)).toContain(buttonStyles.ghost)
    expect(press(quiet)).toContain(buttonStyles.line)
    for (const markup of [cue, quiet]) expect(markup).toContain('شروع آیین')
  })

  it('draws one step per screen, its number and name, and answers its own keys', () => {
    const markup = html(createElement(RoutineFrame, { words: fa, step: 2, back: '→', onLater: noop, children: null }))
    expect(markup).toContain('مرحلهٔ 3 از 5')
    expect(markup).toContain('سناریوها و کارت‌های پلن')
    expect(markup).toContain(OWN_KEYS_ATTRIBUTE)
    expect(markup).toContain('1 / 2 / 3 انتخاب · → قبلی · Esc بعداً')
  })

  it('is never a dialog: no file of the feature draws one', () => {
    const folder = join(ROOT, 'client/features/routine')
    const files = readdirSync(folder, { recursive: true }).map(String).filter((file) => file.endsWith('.tsx') && !file.includes('.test.'))
    expect(files.length).toBeGreaterThan(3)
    for (const file of files) expect(readFileSync(join(folder, file), 'utf8')).not.toMatch(/<Dialog|<dialog/)
  })
})

describe('step 0 — before the chart', () => {
  const step = (identity: string | null): string => html(createElement(BeforeChartStep, { words: fa, identity, account: 'حساب: نامعلوم', news: [fa.newsNone], mood: null, onSeen: noop }))

  it('an empty identity invites him to write it — and «دیدم» is still there: an invitation, not a block', () => {
    const markup = step(null)
    expect(markup).toContain('data-routine-identity="missing"')
    expect(markup).toContain('جملهٔ هویت معاملاتی هنوز نوشته نشده')
    expect(markup).toContain('دیدم')
    expect(markup).not.toMatch(/disabled=""[^>]*data-routine-choice="1"/)
  })

  it('a written one is quoted at the start', () => {
    expect(step('من فقط PLAY-1 اجرا می‌کنم')).toContain('«من فقط PLAY-1 اجرا می‌کنم»')
  })
})

describe('step 1 — the structure, read before it is asked (S1)', () => {
  it('with a prep card: SIG-A’s row and whose trend, the trend to confirm, and «تأیید» / «تغییر»', () => {
    const facts = { prep: PREP, called: null, proposal: null, proposed: proposedOf(PREP, null, null), strength: null }
    const screen = structureScreen('READ', facts, fa, prepFa)
    expect(screen.lines).toEqual(['SIG-A: ترند صعودی · 0.71 · 4.1 ATR', 'سمت پلن‌ها: ترند صعودی (پیشنهاد SIG-A)', 'ساختار امروز: صعودی'])
    expect(screen.choices.map((choice) => choice.label)).toEqual(['تأیید', 'تغییر'])
    expect(html(createElement(StructureStep, { lines: screen.lines, choices: screen.choices, saving: false, onChoose: noop }))).toContain('data-routine-choice="2"')
  })

  it('without one: says so, shows SIG-A’s proposal, and asks the three calls — his call pressed', () => {
    const facts = { prep: null, called: 'DOWN' as const, proposal: PROPOSAL, proposed: proposedOf(null, 'DOWN', PROPOSAL), strength: null }
    const screen = structureScreen('CHANGE', facts, fa, prepFa)
    expect(screen.lines).toEqual(['پرپ خودکار امروز نیست — ساختار را خودتان بگویید.', 'SIG-A: رنج · 0.21 · 1.5 ATR', 'ساختار شما: نزولی', 'ساختار امروز: نزولی'])
    expect(screen.choices.map((choice) => [choice.label, choice.pressed])).toEqual([['صعودی', false], ['نزولی', true], ['رنج', false]])
    expect(proposedOf(null, null, { ...PROPOSAL, label: 'UNKNOWN' })).toBeNull()
  })

  it('then the strength of a trend, with the move × ATR beside it (R1)', () => {
    const screen = structureScreen('STRENGTH', { prep: PREP, called: 'UP', proposal: null, proposed: 'UP', strength: 'WEAK' }, fa, prepFa)
    expect(screen.lines).toEqual(['قدرت روند؟', 'حرکت 4.1 × ATR'])
    expect(screen.choices.map((choice) => [choice.label, choice.pressed])).toEqual([['قوی', false], ['ضعیف', true]])
  })
})

/**
 * **The structure step is the day's symbol's** (DAY-SYMBOLS-1, D-1220): the view's first symbol, its prep card — never
 * the alphabetically first (US500 before XAUUSD) — its own call in force, and SIG-A's proposal only when it read it.
 */
describe('step 1 — on the day’s symbol', () => {
  const US500_PREP: PrepCardView = { ...PREP, run_id: '44444444-4444-4444-8444-444444444444', symbol: 'US500', trend: { trend: 'DOWN', from: 'PROPOSAL' } }
  const PREPS = { a: US500_PREP, b: PREP }
  const call = (n: number, context: DayContext['context'], symbol: string | null): DayContext => ({
    id: `55555555-5555-4555-8555-55555555555${String(n)}`, account_id: PROPOSAL.account_id, day: '2026-11-10', context,
    set_at: `2026-11-10T10:0${String(n)}:00+03:30`, note: '', source: 'OWNER', measured_at: null, symbol,
  })
  const view = (symbols: string[], over: Partial<DayContextsView> = {}): DayContextsView => ({ day: '2026-11-10', rows: [], refused: null, proposal: PROPOSAL, symbols, several_defined: symbols.length > 1, ...over })

  it('reads the day’s symbol’s prep card, never the alphabetically first', () => {
    expect(dayStructureOf(view(['XAUUSD', 'US500']), PREPS)).toMatchObject({ symbol: 'XAUUSD', prep: { symbol: 'XAUUSD' }, prepCardId: 'b', proposal: { symbol: 'XAUUSD' } })
    expect(dayStructureOf(view(['US500', 'XAUUSD']), PREPS)).toMatchObject({ symbol: 'US500', prep: { symbol: 'US500' }, prepCardId: 'a', proposal: null })
    expect(dayStructureOf(view(['US30']), PREPS)).toMatchObject({ symbol: 'US30', prep: null, prepCardId: null })
  })

  it('reads that symbol’s call in force — another symbol’s later call is never it; one from before the symbols is', () => {
    const rows = [call(1, 'UP', 'XAUUSD'), call(2, 'DOWN', 'US500')]
    expect(dayStructureOf(view(['XAUUSD', 'US500'], { rows }), PREPS).called).toBe('UP')
    expect(dayStructureOf(view(['XAUUSD'], { rows: [call(1, 'RANGE', null)] }), PREPS).called).toBe('RANGE')
  })

  it('has no symbol and no prep before the day is read, or for an account that defines nothing', () => {
    expect(dayStructureOf(null, PREPS)).toEqual({ symbol: null, prep: null, prepCardId: null, called: null, proposal: null })
    expect(dayStructureOf(view([]), PREPS)).toMatchObject({ symbol: null, prep: null, proposal: null })
  })
})

describe('step 2 — the scenarios and the No-Trade line', () => {
  const step = (written: boolean, line: string): string =>
    html(createElement(ScenariosStep, { words: fa, levels: null, plans: 1, line, written, saving: false, onLine: noop, onWrite: noop }))

  it('prefills MARKET_PREP’s sentence, says the plans of the day, and offers no button for an empty line', () => {
    const markup = step(false, fa.scenarios.linePrefill)
    expect(markup).toContain('No-Trade: وسط رنج / خلاف روز / بعد از E-Gap')
    expect(markup).toContain('کارت‌های پلن امروز: 1 — 2 تا 3')
    expect(markup).toContain('ثبت خط No-Trade')
    expect(step(false, '  ')).toMatch(/disabled=""[^>]*data-routine-choice="1"/)
  })

  it('once written, says so and moves on — no second line to write', () => {
    const markup = step(true, '')
    expect(markup).toContain('data-routine-no-trade="written"')
    expect(markup).not.toContain('<textarea')
  })
})

describe('the lines', () => {
  it('the account line from the guard’s facts — «—» for what it does not know, never 0', () => {
    expect(accountLineOf(null, 'USD', fa)).toBe('حساب: نامعلوم — نگهبان این حساب را نمی‌پاید')
    // Each figure isolated left to right in the Farsi line (BIDI-1, D-1157): its words read as before, «(نصف)» outside it.
    const line = renderToStaticMarkup(createElement('p', null, accountLineOf({ budget_minor: 20_000, budget_halved: true, daily_room_minor: null, total_room_minor: 150_000, half_risk: false }, 'USD', fa)))
    expect(line.replace(/<[^>]+>/g, ''))
      .toBe('حساب: بودجهٔ امروز 200.00 USD (نصف) · تا سقف روزانه — · تا سقف کل 1,500.00 USD · نصف ریسک (3% از پیک): نه')
    for (const figure of ['200.00 USD', '1,500.00 USD', '3%']) expect(line).toContain(`<bdi dir="ltr">${figure}</bdi>`)
    expect(line).not.toContain('<bdi dir="ltr">200.00 USD (نصف)</bdi>')
  })

  it('today’s news: unknown, none, or each release on the broker’s clock first', () => {
    expect(newsTextOf(undefined, fa)).toEqual(['خبر: نامعلوم — تقویم خوانده نشده'])
    expect(newsTextOf({ state: 'known', events: [] }, fa)).toEqual(['امروز خبر پرتأثیری نیست'])
  })

  it('the finished routine’s line, with what it passed by', () => {
    const row = { account_id: 'a', broker_day: '2026-11-10', prep_confirmed_at: null, strength: null, no_trade_card_id: null, finished_at: '2026-11-10T10:14:05+03:30', skipped_steps: ['MORNING' as const] }
    expect(doneText(row, fa)).toBe('آیین پیش‌بازار انجام شد — 10:14 · رد شده: کارت صبح')
    expect(doneText({ ...row, skipped_steps: [] }, fa)).toBe('آیین پیش‌بازار انجام شد — 10:14')
  })

  it('counts the day’s live #plan cards only', () => {
    expect(planCount([{ kind: 'PLAN', deleted_at: null }, { kind: 'PLAN', deleted_at: '2026-11-10T10:00:00Z' }, { kind: 'NOTE', deleted_at: null }])).toBe(1)
  })

  it('the challenge’s one line atop «آمار» — nothing while off, broken days by date, the end said', () => {
    expect(challengeLine({ state: 'OFF' }, fa)).toBeNull()
    expect(challengeLine({ state: 'NO_LIST', from: '2026-11-02' }, fa)).toBe('چالش یک پلی: این حساب فهرست پلی ندارد — چیزی شمرده نمی‌شود')
    const on = { state: 'ON' as const, from: '2026-11-02', to: '2026-12-01', day_n: 10, over: false, adherent: 4, broken: ['2026-11-03', '2026-11-06'], days: [] }
    expect(challengeLine(on, fa)).toBe('چالش یک پلی: روز 10 از 30 · پایبند 4 · شکسته: 11-03، 11-06')
    expect(challengeLine({ ...on, broken: [], over: true, day_n: 30 }, fa)).toBe('چالش یک پلی تمام شد: پایبند 4 از 30')
  })
})

describe('Settings › «هویت و چالش»', () => {
  it('takes one sentence, or nothing — never two lines or more than 200 characters', () => {
    expect(identityOf('  ')).toEqual({ ok: true, value: null })
    expect(identityOf(' من فقط PLAY-1 اجرا می‌کنم ')).toEqual({ ok: true, value: 'من فقط PLAY-1 اجرا می‌کنم' })
    expect(identityOf('یک\nدو')).toEqual({ ok: false })
    expect(identityOf('x'.repeat(201))).toEqual({ ok: false })
  })

  it('the challenge starts the day it is turned on, keeps its start while on, and has none off', () => {
    expect(challengeFromOf(true, null, '2026-11-10')).toBe('2026-11-10')
    expect(challengeFromOf(true, '2026-11-02', '2026-11-10')).toBe('2026-11-02')
    expect(challengeFromOf(false, '2026-11-02', '2026-11-10')).toBeNull()
  })
})
