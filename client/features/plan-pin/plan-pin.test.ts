import fs from 'node:fs'
import path from 'node:path'

import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'

import type { Card } from '../../../shared/schemas/card.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import type { SetupInUse } from '../../../shared/schemas/setup.ts'
import { ChartLinesSlotContext, type ChartLinesSlot } from '../../app/chartLinesSlot.ts'
import type { Language } from '../../app/language.ts'
import { LanguageContext, wordsFor } from '../../app/locale/useWords.ts'
import type { CardKindId } from '../../../shared/card-kinds/types.ts'
import { kindNameOf } from '../cards/kinds/index.ts'
import { clipboardValueOf, COPY_FIELDS } from '../cards/risk/clipboardValue.ts'
import { RISK_WORDS } from '../cards/risk/locale/index.ts'
import { PIN_WORDS } from './locale/index.ts'
import { PANEL_LINES_STORAGE_KEY, readPanelLines, writePanelLines } from './panelLines.ts'
import { guardMayRead, setPanelOpen } from './panelOpen.ts'
import { fitWindow, panelSizeOf, pipHostOf, PLANS_IN_VIEW, TAB_SIZE, tabSizeOf, type PipHost } from './pip.ts'
import { PlanPinButton, type PlanPinSource } from './PlanPinButton.tsx'
import { copyFigure, PlanPanel, type PanelLinesShown, type Pressed } from './PlanPanel.tsx'
import { panelReadOf, panelRowsOf, rowCountOf, type PanelRead } from './rows.ts'

/**
 * **The plans panel** (PIN-1, D-1005, D-1006; compact since PANEL-2, D-1132) — pure helpers + static markup (D-034): the
 * list for 0, 1 and 3 open plans, each plan two lines, approximate-only, a copy that writes exactly the number, the chart
 * switches behind one icon, the size the window opens at, and no button where the API is missing (the brief's item 6).
 * The real window — a press in it, the clipboard, the page's refresh, the list scrolling — is `e2e/plan-pin.spec.ts`.
 *
 * Red-proofs, each against this file alone: an approximate plan offering its lots; a failed re-read keeping the old
 * numbers; a framed page given a host; the guard's gate ignoring the panel; a figure copied as its rendered text. PANEL-2:
 * a lacking price drawn «—»; the switches drawn while put away; the icon drawn with no slot; a sign whose place is not
 * kept; the opening size not held at four plans; a storage that throws read as shown. CHART-1 (D-1133): the tablist drawn
 * with no tabs given; the plans left out of their own tab; a tab's size not asked for the plans' count; a refused
 * resize let through.
 */
const ACCOUNT = '11111111-1111-4111-8111-00000000000a'
const TODAY = '2026-11-16'

const plan = (id: string, over: Partial<Card>): Card => ({
  id: `11111111-1111-4111-8111-00000000000${id}`, account_id: ACCOUNT, kind: 'PLAN', day: TODAY, occurred_at: `${TODAY}T10:4${id}:00+03:30`,
  scenario_label: null, symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: null, stop_price_scaled: null, target_price_scaled: null,
  volume_lots_hundredths: null, target2_price_scaled: null, part1_lots_hundredths: null, mt5_ticket: null, setup_id: null, ...over,
}) as Card

/** The 14b brief's own plan: 1.50 lot, gold long from 3358.42, stop 3352.10, target 3371.30. */
const GOLD_PLAN = plan('1', { entry_price_scaled: 335_842, stop_price_scaled: 335_210, target_price_scaled: 337_130, volume_lots_hundredths: 150, setup_id: 'p1' })
/** A five-decimal pair, a short, «بدون پلی», his label for an either/or plan. */
const PAIR_PLAN = plan('2', { symbol: 'EURUSD', direction: 'SHORT', scenario_label: 'Fade A', entry_price_scaled: 116_752, stop_price_scaled: 117_000, target_price_scaled: 116_500, volume_lots_hundredths: 4, setup_id: 'NONE' })
/** GOLD_PLAN with a second target: 0.80 of its 1.50 at the first, the rest at 3380.00. */
const TWO_PLAN: Card = { ...GOLD_PLAN, target2_price_scaled: 338_000, part1_lots_hundredths: 80 }
/** A prep plan before its trigger: symbol, side and lots — no price typed (UX-8 A1). */
const PREP_PLAN = plan('3', { volume_lots_hundredths: 30, setup_id: 'p1' })

const instrument = (symbol: string, price_scale: number): Instrument => ({ account_id: ACCOUNT, symbol, price_scale }) as Instrument
const INSTRUMENTS = [instrument('XAUUSD', 100), instrument('EURUSD', 100_000)]
const AT = '2026-11-13T08:00:00Z'
const SETUPS: SetupInUse[] = [{
  id: 'p1', name: 'PLAY-1', version: '1', description: '', own_exit_plan: 0, rr_min_hundredths: null, day_context: null, retired_at: null, created_at: AT, updated_at: AT, checklist: [], cards: 0,
}]

/** A kind's name as the English panel reads it (UX-11 item 5): «Plan», never «#plan». */
const NAME = (kind: CardKindId): string => kindNameOf(kind, 'en')
const ready = (plans: readonly Card[]): PanelRead => panelReadOf({ data: plans, error: null }, { data: INSTRUMENTS, error: null }, SETUPS, TODAY, NAME)

describe('what a row of the panel shows', () => {
  it('is nothing at all with no open plan', () => {
    expect(panelRowsOf([], INSTRUMENTS, SETUPS, TODAY, NAME)).toEqual([])
  })

  it('is one plan’s name, time, play and side, and each figure exactly `clipboardValueOf`’s, in MetaTrader’s order', () => {
    const [row] = panelRowsOf([GOLD_PLAN], INSTRUMENTS, SETUPS, TODAY, NAME)
    expect(row).toMatchObject({ name: 'Plan · XAUUSD · 10:41', time: '10:41', play: { title: 'PLAY-1 v1' }, side: 'LONG', symbol: 'XAUUSD', inMt5: false, approximate: false })
    expect(row?.figures.map((figure) => figure.field)).toEqual([...COPY_FIELDS])
    expect(row?.figures.map((figure) => figure.value)).toEqual(COPY_FIELDS.map((field) => clipboardValueOf(field, GOLD_PLAN, { price_scale: 100 })))
    expect(row?.figures.map((figure) => figure.value)).toEqual(['1.50', '3358.42', '3352.10', '3371.30'])
  })

  it('keeps three plans in the page’s order — a five-decimal pair at its scale, «Main», and the prep plan approximate', () => {
    const rows = panelRowsOf([GOLD_PLAN, PAIR_PLAN, PREP_PLAN], INSTRUMENTS, SETUPS, TODAY, NAME)
    expect(rows.map((row) => row.id)).toEqual([GOLD_PLAN.id, PAIR_PLAN.id, PREP_PLAN.id])
    expect(rows[1]).toMatchObject({ name: 'Fade A · EURUSD · 10:42', play: { title: 'Main' }, side: 'SHORT' })
    expect(rows[1]?.figures.map((figure) => figure.value)).toEqual(['0.04', '1.16752', '1.17000', '1.16500'])
    expect(rows[2]).toMatchObject({ approximate: true, figures: [] })
  })

  it('offers nothing of an approximate plan, its lots included (the brief: nothing to copy)', () => {
    const [row] = panelRowsOf([PREP_PLAN], INSTRUMENTS, SETUPS, TODAY, NAME)
    expect(row?.approximate).toBe(true)
    expect(row?.figures).toEqual([])
  })

  it('is approximate only when entry, stop and target are all empty — one typed price is a plan of numbers', () => {
    const [row] = panelRowsOf([{ ...PREP_PLAN, stop_price_scaled: 335_000 }], INSTRUMENTS, SETUPS, TODAY, NAME)
    expect(row?.approximate).toBe(false)
    expect(row?.figures.map((figure) => figure.value)).toEqual(['0.30', null, '3350.00', null])
  })

  it('offers no figure of a symbol with no definition — no scale, no number (P1)', () => {
    const [row] = panelRowsOf([{ ...GOLD_PLAN, symbol: 'US30' }], INSTRUMENTS, SETUPS, TODAY, NAME)
    expect(row?.figures.map((figure) => figure.value)).toEqual([null, null, null, null])
  })

  it('marks a plan MetaTrader already holds and keeps its figures (his Q3)', () => {
    const [row] = panelRowsOf([{ ...GOLD_PLAN, mt5_ticket: 'ORDER:9001' }], INSTRUMENTS, SETUPS, TODAY, NAME)
    expect(row?.inMt5).toBe(true)
    expect(row?.figures.every((figure) => figure.value !== null)).toBe(true)
  })

  it('names a plan of another day with its day, and a play the list does not hold by its id', () => {
    const [row] = panelRowsOf([{ ...GOLD_PLAN, day: '2026-11-13', setup_id: 'gone' }], INSTRUMENTS, SETUPS, TODAY, NAME)
    expect(row?.name).toBe('Plan · XAUUSD · 13 Nov 10:41')
    expect(row?.time, 'the block’s first word carries the day too').toBe('13 Nov 10:41')
    expect(row?.play).toEqual({ title: 'gone' })
  })
})

describe('what the panel can say of the page’s two reads', () => {
  it('shows no number once either read failed, even with the last answer still held (D-1005)', () => {
    expect(panelReadOf({ data: [GOLD_PLAN], error: 'offline' }, { data: INSTRUMENTS, error: null }, SETUPS, TODAY, NAME)).toEqual({ state: 'failed' })
    expect(panelReadOf({ data: [GOLD_PLAN], error: null }, { data: INSTRUMENTS, error: 'offline' }, SETUPS, TODAY, NAME)).toEqual({ state: 'failed' })
  })

  it('waits for both reads before it lists anything', () => {
    expect(panelReadOf({ data: null, error: null }, { data: INSTRUMENTS, error: null }, SETUPS, TODAY, NAME)).toEqual({ state: 'loading' })
    expect(panelReadOf({ data: [GOLD_PLAN], error: null }, { data: null, error: null }, SETUPS, TODAY, NAME)).toEqual({ state: 'loading' })
  })
})

const COPIED_ENTRY: Pressed = { id: GOLD_PLAN.id, half: null, field: 'entry', outcome: 'copied' }
const HIDDEN: PanelLinesShown = { shown: false, onShow: () => undefined }
const SHOWN: PanelLinesShown = { shown: true, onShow: () => undefined }

const draw = (read: PanelRead, pressed: Pressed | null = null, language: Language = 'fa', lines: PanelLinesShown = HIDDEN): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: language },
    createElement(PlanPanel, { account: 'Alpari demo', read, pressed, onCopy: () => undefined, lines })))

/**
 * **The `chart-lines` module's switches, put away behind one icon** (UX-11 item 3, D-1067; PANEL-2 his Q2 = A, D-1132):
 * the head's chart icon only where the page provides the slot (rule 2, off means absent); pressed, the module's row
 * under every plan — an approximate plan's too, whose ≈ lines the chart draws; put away, none.
 * Red-proofs, against this file alone: the slot placed inside the prices' branch — the approximate plan's block red; the
 * switches drawn while put away; the icon drawn with no slot.
 */
describe('the plan’s lines on the chart, behind the head’s one icon', () => {
  const slot: ChartLinesSlot = { cardMark: () => null, panelLines: (id) => createElement('span', { 'data-slot-lines': id }) }
  const drawWith = (read: PanelRead, lines: PanelLinesShown): string =>
    renderToStaticMarkup(createElement(LanguageContext, { value: 'en' }, createElement(ChartLinesSlotContext, { value: slot },
      createElement(PlanPanel, { account: 'Alpari demo', read, pressed: null, onCopy: () => undefined, lines }))))
  const en = wordsFor(PIN_WORDS, 'en')

  it('shows the module’s part under every plan once shown, the approximate plan’s too, after its prices', () => {
    const markup = drawWith(ready([GOLD_PLAN, PREP_PLAN]), SHOWN)
    for (const one of [GOLD_PLAN, PREP_PLAN]) expect(blockOf(markup, one.id)).toContain(`data-slot-lines="${one.id}"`)
    const gold = blockOf(markup, GOLD_PLAN.id)
    expect(gold.indexOf('data-pin-figure="target"')).toBeLessThan(gold.indexOf('data-slot-lines'))
    expect(markup).toMatch(new RegExp(`aria-pressed="true"[^>]*aria-label="${en.lines}"|aria-label="${en.lines}"[^>]*aria-pressed="true"`))
    expect(markup).toContain('data-pin-lines-shown="shown"')
  })

  it('puts them away by default: the icon, not pressed, and no row of switches', () => {
    const markup = drawWith(ready([GOLD_PLAN, PREP_PLAN]), HIDDEN)
    expect(markup).not.toContain('data-slot-lines')
    expect(markup).toContain('data-pin-lines-shown="hidden"')
    expect(markup).toMatch(new RegExp(`aria-pressed="false"[^>]*aria-label="${en.lines}"|aria-label="${en.lines}"[^>]*aria-pressed="false"`))
    expect(markup.indexOf('data-pin-lines-shown'), 'the icon is in the head, before the plans').toBeLessThan(markup.indexOf('data-pin-plans'))
  })

  it('draws neither the icon nor the switches where no page provides the slot, even if he last showed them', () => {
    const markup = draw(ready([GOLD_PLAN, PREP_PLAN]), null, 'en', SHOWN)
    expect(markup).not.toContain('data-slot-lines')
    expect(markup).not.toContain('data-pin-lines-shown')
    expect(markup).not.toContain(en.lines)
  })
})

/** One plan's `<li>`, so a test reads one block and not its neighbours'. */
const blockOf = (markup: string, id: string): string => {
  const start = markup.indexOf(`data-pin-row="${id}"`)
  return start === -1 ? '' : markup.slice(start, markup.indexOf('</li>', start))
}
/** A block's first line, its second (the prices), each as drawn. */
const firstLineOf = (block: string): string => block.slice(block.indexOf('data-pin-meta'), block.indexOf('</p>', block.indexOf('data-pin-meta')))
const pricesOf = (block: string): string => {
  const start = block.indexOf('data-pin-prices')
  return start === -1 ? '' : block.slice(start, block.indexOf('</bdi>', block.lastIndexOf('data-pin-figure')) + 6)
}
const buttonsIn = (markup: string): number => markup.split('<button').length - 1
const copyValuesIn = (markup: string): string[] => [...markup.matchAll(/data-copy-value="([^"]+)"/g)].map((match) => match[1] ?? '')
const figuresIn = (markup: string): string[] => [...markup.matchAll(/data-pin-figure="([^"]+)"/g)].map((match) => match[1] ?? '')
/** What a press's sign holds: its state, and whether a glyph is drawn in it. */
const signOf = (markup: string, field: string): string => {
  const press = markup.indexOf(`data-pin-figure="${field}"`)
  const sign = markup.indexOf('data-pin-sign=', press)
  return markup.slice(sign, markup.indexOf('</span>', sign))
}

describe('the panel as drawn — two lines a plan (PANEL-2, his Q1 = A)', () => {
  const fa = wordsFor(PIN_WORDS, 'fa')
  const risk = wordsFor(RISK_WORDS, 'fa')

  it('says so in one line with no open plan, and offers nothing', () => {
    const markup = draw(ready([]))
    expect(markup).toContain(`>${fa.none}<`)
    expect(markup).not.toContain('data-pin-row')
    expect(buttonsIn(markup)).toBe(0)
  })

  it('draws one plan as `time · side · symbol · lots`, then «E · SL · TP» — each number a press holding exactly what it copies', () => {
    const markup = draw(ready([GOLD_PLAN]))
    expect(markup.split('data-pin-row=').length - 1).toBe(1)
    const gold = blockOf(markup, GOLD_PLAN.id)
    const first = firstLineOf(gold)
    for (const part of ['>10:41<', `${risk.fields.long}`, '>XAUUSD<', 'data-copy-value="1.50"']) expect(first).toContain(part)
    expect(first.indexOf('10:41')).toBeLessThan(first.indexOf(risk.fields.long))
    expect(first.indexOf(risk.fields.long)).toBeLessThan(first.indexOf('XAUUSD'))
    expect(first.indexOf('XAUUSD')).toBeLessThan(first.indexOf('data-copy-value="1.50"'))
    const prices = pricesOf(gold)
    expect(prices).toMatch(/^data-pin-prices[^>]*>/)
    expect(figuresIn(prices)).toEqual(['entry', 'stop', 'target'])
    for (const mark of ['>E<', '>SL<', '>TP<']) expect(prices).toContain(mark)
    expect(copyValuesIn(markup)).toEqual(['1.50', '3358.42', '3352.10', '3371.30'])
    for (const value of copyValuesIn(markup)) expect(markup).toContain(`data-pin-value="true">${value}<`)
    expect(markup).toContain(`>${fa.heading} <`)
    expect(markup).toContain('>Alpari demo<')
  })

  it('no longer draws the plan’s name or play — they name its prices for a screen reader', () => {
    const gold = blockOf(draw(ready([GOLD_PLAN])), GOLD_PLAN.id)
    expect(gold).not.toContain('>PLAY-1 v1<')
    expect(gold).toContain('aria-label="Plan · XAUUSD · 10:41 · PLAY-1 v1"')
  })

  it('draws three plans in order, the approximate one saying so with no press in its block, its lots included', () => {
    const markup = draw(ready([GOLD_PLAN, PAIR_PLAN, PREP_PLAN]))
    expect([...markup.matchAll(/data-pin-row="([^"]+)"/g)].map((match) => match[1])).toEqual([GOLD_PLAN.id, PAIR_PLAN.id, PREP_PLAN.id])
    expect(copyValuesIn(markup)).toEqual(['1.50', '3358.42', '3352.10', '3371.30', '0.04', '1.16752', '1.17000', '1.16500'])
    const prep = blockOf(markup, PREP_PLAN.id)
    expect(prep).toContain(fa.approximate)
    expect(buttonsIn(prep)).toBe(0)
    expect(prep).not.toContain('0.30')
    expect(prep).not.toContain('data-pin-prices')
  })

  it('leaves out a price the plan lacks — never «—» (the pair’s rule, P1)', () => {
    const markup = draw(ready([{ ...PREP_PLAN, stop_price_scaled: 335_000 }]))
    expect(copyValuesIn(markup)).toEqual(['0.30', '3350.00'])
    expect(figuresIn(markup)).toEqual(['volume', 'stop'])
    expect(markup).not.toContain('—')
    expect(markup).not.toContain('data-empty')
  })

  it('offers nothing of a symbol with no definition — no scale, no number', () => {
    const markup = draw(ready([{ ...GOLD_PLAN, symbol: 'US30' }]))
    expect(buttonsIn(blockOf(markup, GOLD_PLAN.id))).toBe(0)
    expect(markup).not.toContain('data-pin-prices')
  })

  it('shows no number at all when the read failed — a stale stop must not be pasteable', () => {
    const markup = draw({ state: 'failed' })
    expect(markup).toContain(fa.readFailed)
    expect(buttonsIn(markup)).toBe(0)
  })

  it('keeps every sign’s place, empty, so a press moves nothing', () => {
    const markup = draw(ready([GOLD_PLAN]))
    for (const field of ['volume', 'entry', 'stop', 'target']) expect(signOf(markup, field)).toBe('data-pin-sign="idle">')
  })

  it('ticks the pressed figure only, and says «کپی شد» for a screen reader', () => {
    const markup = draw(ready([GOLD_PLAN, PAIR_PLAN]), { id: GOLD_PLAN.id, half: null, field: 'entry', outcome: 'copied' })
    const gold = blockOf(markup, GOLD_PLAN.id)
    expect(gold).toMatch(/data-pin-figure="entry"[^>]*data-state="copied"/)
    expect(signOf(gold, 'entry')).toMatch(/^data-pin-sign="copied"><svg/)
    for (const field of ['volume', 'stop', 'target']) expect(signOf(gold, field)).toBe('data-pin-sign="idle">')
    expect(blockOf(markup, PAIR_PLAN.id)).not.toContain('data-pin-sign="copied"')
    expect(markup).toMatch(new RegExp(`role="status"[^>]*>${risk.copy.done}<`))
  })

  it('marks a refused figure with its sign, and the approved sentence under the list', () => {
    const markup = draw(ready([GOLD_PLAN]), { id: GOLD_PLAN.id, half: null, field: 'stop', outcome: 'failed' })
    expect(markup).toMatch(/data-pin-figure="stop"[^>]*data-state="failed"/)
    expect(signOf(markup, 'stop')).toMatch(/^data-pin-sign="failed"><svg/)
    expect(markup).toMatch(new RegExp(`role="alert"[^>]*>${risk.copy.failed}<`))
  })

  it('marks a plan MetaTrader holds, its figures still presses (his Q3)', () => {
    const markup = draw(ready([{ ...GOLD_PLAN, mt5_ticket: 'ORDER:9001' }]))
    expect(firstLineOf(blockOf(markup, GOLD_PLAN.id))).toContain(fa.inMt5)
    expect(copyValuesIn(markup)).toHaveLength(4)
  })

  it('speaks English in English', () => {
    expect(draw(ready([]), null, 'en')).toContain('>No open plan.<')
    expect(draw(ready([PREP_PLAN]), null, 'en')).toContain('Approximate figures — nothing to copy.')
  })
})

/**
 * **A two-target plan is two rows to copy, one per half** (PLAN-PARTS-2, D-1246): typed by hand from one row it was one order for both
 * halves at the first target. Red-proofs, this file alone: the plan's total on a half; the first target on both; one row for the
 * plan; the switches under both halves; a press answered by both; the window asked for by the plans' count.
 */
describe('a two-target plan in the panel', () => {
  const rows = panelRowsOf([TWO_PLAN, PAIR_PLAN], INSTRUMENTS, SETUPS, TODAY, NAME)
  const halfOf = (markup: string, half: 1 | 2): string => {
    const start = markup.indexOf(`data-pin-half="${String(half)}"`)
    return start === -1 ? '' : markup.slice(start, markup.indexOf('</li>', start))
  }

  it('is two rows: each half’s own lots at its own target, the entry and the stop on both — never the total', () => {
    expect(rows.map((row) => [row.id, row.half])).toEqual([[TWO_PLAN.id, 1], [TWO_PLAN.id, 2], [PAIR_PLAN.id, null]])
    expect(rows.map((row) => row.figures.map((figure) => figure.value))).toEqual([
      ['0.80', '3358.42', '3352.10', '3371.30'], ['0.70', '3358.42', '3352.10', '3380.00'], ['0.04', '1.16752', '1.17000', '1.16500'],
    ])
    const markup = draw(ready([TWO_PLAN]))
    expect(copyValuesIn(markup)).toEqual(['0.80', '3358.42', '3352.10', '3371.30', '0.70', '3358.42', '3352.10', '3380.00'])
    expect(markup).not.toContain('1.50')
  })

  it('names each half before its lots, and to a screen reader', () => {
    for (const [language, first, second] of [['fa', 'نیمهٔ اول', 'نیمهٔ دوم'], ['en', 'First half', 'Second half']] as const) {
      const markup = draw(ready([TWO_PLAN]), null, language)
      for (const [half, name] of [[1, first], [2, second]] as const) {
        const line = firstLineOf(halfOf(markup, half))
        expect(line.indexOf(name)).toBeGreaterThan(line.indexOf('XAUUSD'))
        expect(line.indexOf(name)).toBeLessThan(line.indexOf('data-pin-figure="volume"'))
        expect(halfOf(markup, half)).toContain(` · PLAY-1 v1 · ${name}"`)
      }
    }
  })

  it('answers a press on the half that was pressed alone', () => {
    const markup = draw(ready([TWO_PLAN]), { id: TWO_PLAN.id, half: 2, field: 'entry', outcome: 'copied' })
    expect(signOf(halfOf(markup, 1), 'entry')).toBe('data-pin-sign="idle">')
    expect(signOf(halfOf(markup, 2), 'entry')).toMatch(/^data-pin-sign="copied"><svg/)
  })

  it('has its chart switches once, under its second half', () => {
    const slot: ChartLinesSlot = { cardMark: () => null, panelLines: (id) => createElement('span', { 'data-slot-lines': id }) }
    const markup = renderToStaticMarkup(createElement(LanguageContext, { value: 'en' }, createElement(ChartLinesSlotContext, { value: slot },
      createElement(PlanPanel, { account: 'Alpari demo', read: ready([TWO_PLAN]), pressed: null, onCopy: () => undefined, lines: SHOWN }))))
    expect(markup.split('data-slot-lines=').length - 1).toBe(1)
    expect(halfOf(markup, 2)).toContain('data-slot-lines')
  })

  it('takes the room of two in the window he opens', () => {
    expect(rowCountOf([])).toBe(0)
    expect(rowCountOf([TWO_PLAN, PAIR_PLAN, PREP_PLAN])).toBe(4)
  })
})

/**
 * **A one-target plan's row is unchanged, markup for markup** (PLAN-PARTS-2, D-1246): three plans drawn whole in both languages, one
 * figure just copied, held to markup taken from the code of `9dc9ca8a`, before the panel knew of halves.
 */
describe('a one-target plan in the panel', () => {
  it('is drawn as it was before a plan could be two rows', () => {
    const plans = ready([GOLD_PLAN, { ...PAIR_PLAN, mt5_ticket: 'ORDER:9001' }, PREP_PLAN])
    const drawn = Object.fromEntries((['fa', 'en'] as const).map((language) => [language, draw(plans, COPIED_ENTRY, language).replaceAll(/(_[A-Za-z]+)_[0-9a-f]{6}/g, '$1')]))
    expect(drawn).toEqual(JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'one-target-row.fixture.json'), 'utf8')))
  })
})

/**
 * **The size the window opens at** (PANEL-2, D-1132): the page cannot resize it later without a press of his, so the
 * open plans' count chooses its height — one to four compact plans, a fifth scrolls; 320 px wide, always.
 */
describe('the size the window is asked for', () => {
  it('is 320 wide and as tall as one to four plans, never more', () => {
    const heights = [0, 1, 2, 3, 4, 5, 12].map((count) => panelSizeOf(count))
    for (const size of heights) expect(size.width).toBe(320)
    expect(PLANS_IN_VIEW).toBe(4)
    expect(heights[0], 'no plan: the size of one, for its sentence').toEqual(heights[1])
    expect(heights.slice(1, 5).map((size) => size.height)).toEqual([108, 160, 212, 264])
    expect(heights[5], 'a fifth plan scrolls').toEqual(heights[4])
    expect(heights[6]).toEqual(heights[4])
  })
})

/** **Put away, remembered in this browser** (PANEL-2, his Q2 = A): one key; storage that throws reads hidden. */
describe('whether the switches show, remembered', () => {
  const memory = (): Map<string, string> & { getItem: (key: string) => string | null; setItem: (key: string, value: string) => void; removeItem: (key: string) => void } =>
    Object.assign(new Map<string, string>(), {
      getItem(this: Map<string, string>, key: string) { return this.get(key) ?? null },
      setItem(this: Map<string, string>, key: string, value: string) { this.set(key, value) },
      removeItem(this: Map<string, string>, key: string) { this.delete(key) },
    })
  const throwing = { getItem: (): never => { throw new Error('blocked') }, setItem: (): never => { throw new Error('blocked') }, removeItem: (): never => { throw new Error('blocked') } }

  it('reads hidden with nothing stored, and shown after a show', () => {
    const storage = memory()
    expect(readPanelLines(() => storage)).toBe(false)
    expect(writePanelLines(() => storage, true)).toBe(true)
    expect(storage.get(PANEL_LINES_STORAGE_KEY)).toBe('shown')
    expect(readPanelLines(() => storage)).toBe(true)
  })

  it('takes the key away when put away again — nothing else is ever written', () => {
    const storage = memory()
    writePanelLines(() => storage, true)
    writePanelLines(() => storage, false)
    expect([...storage.keys()]).toEqual([])
    expect(readPanelLines(() => storage)).toBe(false)
  })

  it('reads hidden, never an error, from a storage that throws — and says the choice was not kept', () => {
    expect(readPanelLines(() => throwing)).toBe(false)
    expect(writePanelLines(() => throwing, true)).toBe(false)
  })
})

/**
 * **The panel with tabs** (CHART-1, the plan's §2.4; D-1133): where the module's slot gives tabs, a tablist between the
 * head and the plans — «پلن‌ها» shown, the plans exactly as PANEL-2 draws them inside its panel; given none, no tablist.
 */
describe('the panel with the module’s tabs', () => {
  const lines = (id: string) => createElement('span', { 'data-slot-lines': id })
  const tabbed: ChartLinesSlot = {
    cardMark: () => null, panelLines: lines,
    panelTabs: { plans: 'Plans', others: [{ key: 'levels', label: 'Levels', panel: createElement('p', { 'data-levels-stand-in': '' }) }] },
  }
  const drawWith = (slot: ChartLinesSlot): string =>
    renderToStaticMarkup(createElement(LanguageContext, { value: 'en' }, createElement(ChartLinesSlotContext, { value: slot },
      createElement(PlanPanel, { account: 'Alpari demo', read: ready([GOLD_PLAN]), pressed: null, onCopy: () => undefined, lines: HIDDEN }))))

  it('draws the tablist between the head and the plans, «پلن‌ها» shown and its panel the plans themselves', () => {
    const markup = drawWith(tabbed)
    const head = markup.indexOf('</header>')
    const list = markup.indexOf('role="tablist"')
    const panel = markup.indexOf('role="tabpanel"')
    expect(head).toBeGreaterThan(-1)
    expect(list).toBeGreaterThan(head)
    expect(panel).toBeGreaterThan(list)
    expect(markup.indexOf('data-pin-plans')).toBeGreaterThan(panel)
    expect(markup).toMatch(/aria-selected="true"[^>]*data-tab="plans"/)
    expect(markup).toContain(`data-pin-row="${GOLD_PLAN.id}"`)
    expect(markup).not.toContain('data-levels-stand-in')
    expect(markup, 'the head’s chart icon is the plans’').toContain('data-pin-lines-shown')
  })

  it('draws no tablist where the slot gives none — the panel as PANEL-2 left it', () => {
    const markup = drawWith({ cardMark: tabbed.cardMark, panelLines: tabbed.panelLines })
    expect(markup).not.toContain('role="tab')
    expect(markup).toContain('</header><section')
  })
})

describe('the size a tab asks for when he presses it', () => {
  it('is the plans’ own height with the tablist for «پلن‌ها», and room for a box and a list for the others', () => {
    expect(panelSizeOf(2, 'tabbed').height, 'the tab bar: 32 px, its rule and the gap under it').toBe(panelSizeOf(2).height + 41)
    expect(tabSizeOf('plans', 2)).toEqual(panelSizeOf(2, 'tabbed'))
    expect(tabSizeOf('plans', 9)).toEqual(panelSizeOf(4, 'tabbed'))
    expect(tabSizeOf('levels', 2)).toEqual(TAB_SIZE)
    expect(TAB_SIZE).toEqual({ width: 320, height: 560 })
  })

  it('asks the window for that content height, its width kept, the window’s frame added', () => {
    const asked: number[][] = []
    fitWindow({ outerWidth: 336, outerHeight: 470, innerHeight: 420, resizeTo: (width, height) => { asked.push([width, height]) } }, { width: 320, height: 200 })
    expect(asked).toEqual([[336, 250]])
  })

  it('lets a refused resize go: the window stays his', () => {
    const view = { outerWidth: 320, outerHeight: 470, innerHeight: 420, resizeTo: (): never => { throw new Error('NotAllowedError') } }
    expect(() => { fitWindow(view, TAB_SIZE) }).not.toThrow()
  })
})

describe('a press writes exactly the number', () => {
  const viewWriting = (written: string[], fails = false) => ({
    navigator: {
      clipboard: {
        writeText: (text: string): Promise<void> => {
          if (fails) return Promise.reject(new Error('Document is not focused.'))
          written.push(text)
          return Promise.resolve()
        },
      },
    },
  })

  it('puts the button’s own number on the panel window’s clipboard, and nothing else', async () => {
    const [entry] = copyValuesIn(draw(ready([GOLD_PLAN]))).slice(1, 2)
    const written: string[] = []
    expect(await copyFigure(viewWriting(written), entry ?? '')).toBe('copied')
    expect(written).toEqual(['3358.42'])
  })

  it('answers «failed» for a refused write and for a window with no clipboard', async () => {
    expect(await copyFigure(viewWriting([], true), '3358.42')).toBe('failed')
    expect(await copyFigure({ navigator: {} }, '3358.42')).toBe('failed')
  })
})

describe('where the API is missing, there is no button', () => {
  const host: PipHost = { requestWindow: () => Promise.reject(new Error('not in a test')) }
  const view = (api: unknown, framed = false): { top: unknown; documentPictureInPicture?: unknown } => {
    const self: { top: unknown; documentPictureInPicture?: unknown } = { top: null, documentPictureInPicture: api }
    self.top = framed ? {} : self
    return self
  }

  it('finds a host only for a top-level page whose API has a `requestWindow` function', () => {
    expect(pipHostOf(view(host))).toBe(host)
    expect(pipHostOf(view(undefined))).toBeNull()
    expect(pipHostOf(view({}))).toBeNull()
    expect(pipHostOf(view({ requestWindow: 'no' }))).toBeNull()
    expect(pipHostOf(view(host, true)), 'the simulator runs framed, and the API refuses a frame').toBeNull()
  })

  const SOURCE: PlanPinSource = { accountName: 'Alpari demo', openPlans: { data: [], error: null }, instruments: { data: INSTRUMENTS, error: null } }
  const button = (pip: PipHost | null): string =>
    renderToStaticMarkup(createElement(LanguageContext, { value: 'fa' }, createElement(PlanPinButton, { host: pip, source: SOURCE })))

  it('draws nothing with no host, and «پنل پلن‌ها», not pressed, with one', () => {
    expect(button(null)).toBe('')
    expect(button(host)).toMatch(new RegExp(`aria-pressed="false"[^>]*>${wordsFor(PIN_WORDS, 'fa').button}<`))
  })
})

describe('the guard’s read while the panel is open (his Q1)', () => {
  afterEach(() => { setPanelOpen(false) })

  it('runs for a visible journal, and for a hidden one only while the panel is open', () => {
    expect(guardMayRead('visible')).toBe(true)
    expect(guardMayRead('hidden')).toBe(false)
    setPanelOpen(true)
    expect(guardMayRead('hidden')).toBe(true)
    setPanelOpen(false)
    expect(guardMayRead('hidden')).toBe(false)
  })
})
