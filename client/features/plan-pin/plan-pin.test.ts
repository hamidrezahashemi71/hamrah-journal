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
import { guardMayRead, setPanelOpen } from './panelOpen.ts'
import { pipHostOf, type PipHost } from './pip.ts'
import { PlanPinButton, type PlanPinSource } from './PlanPinButton.tsx'
import { copyFigure, PlanPanel, type Pressed } from './PlanPanel.tsx'
import { panelReadOf, panelRowsOf, type PanelRead } from './rows.ts'

/**
 * **The plans panel** (PIN-1, D-1005, D-1006) — pure helpers + static markup (D-034): the list for 0, 1 and 3 open plans,
 * approximate-only, a copy that writes exactly the number, and no button where the API is missing (the brief's item 6).
 * The real window — a press in it, the clipboard, the page's refresh — is `e2e/plan-pin.spec.ts`.
 *
 * Red-proofs, each against this file alone: an approximate plan offering its lots; a failed re-read keeping the old
 * numbers; a framed page given a host; the guard's gate ignoring the panel; a figure copied as its rendered text.
 */
const ACCOUNT = '11111111-1111-4111-8111-00000000000a'
const TODAY = '2026-11-16'

const plan = (id: string, over: Partial<Card>): Card => ({
  id: `11111111-1111-4111-8111-00000000000${id}`, account_id: ACCOUNT, kind: 'PLAN', day: TODAY, occurred_at: `${TODAY}T10:4${id}:00+03:30`,
  scenario_label: null, symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: null, stop_price_scaled: null, target_price_scaled: null,
  volume_lots_hundredths: null, mt5_ticket: null, setup_id: null, ...over,
}) as Card

/** The 14b brief's own plan: 1.50 lot, gold long from 3358.42, stop 3352.10, target 3371.30. */
const GOLD_PLAN = plan('1', { entry_price_scaled: 335_842, stop_price_scaled: 335_210, target_price_scaled: 337_130, volume_lots_hundredths: 150, setup_id: 'p1' })
/** A five-decimal pair, a short, «بدون پلی», his label for an either/or plan. */
const PAIR_PLAN = plan('2', { symbol: 'EURUSD', direction: 'SHORT', scenario_label: 'Fade A', entry_price_scaled: 116_752, stop_price_scaled: 117_000, target_price_scaled: 116_500, volume_lots_hundredths: 4, setup_id: 'NONE' })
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

  it('is one plan’s name, play and side, and each figure exactly `clipboardValueOf`’s, in MetaTrader’s order', () => {
    const [row] = panelRowsOf([GOLD_PLAN], INSTRUMENTS, SETUPS, TODAY, NAME)
    expect(row).toMatchObject({ name: 'Plan · XAUUSD · 10:41', play: { title: 'PLAY-1 v1' }, side: 'LONG', symbol: 'XAUUSD', inMt5: false, approximate: false })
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

const draw = (read: PanelRead, pressed: Pressed | null = null, language: Language = 'fa'): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: language },
    createElement(PlanPanel, { account: 'Alpari demo', read, pressed, onCopy: () => undefined })))

/**
 * **The `chart-lines` module's switches, through its slot** (UX-11 item 3, D-1067): under each plan's figures — an
 * approximate plan's too, whose ≈ lines the chart draws — once the page provides the slot; none without it (rule 2).
 * Red-proof, against this file alone: the slot placed inside the figures' branch — the approximate plan's block red.
 */
describe('the plan’s lines on the chart, through the module’s slot', () => {
  const slot: ChartLinesSlot = { cardMark: () => null, panelLines: (id) => createElement('span', { 'data-slot-lines': id }) }
  const drawWith = (read: PanelRead): string =>
    renderToStaticMarkup(createElement(LanguageContext, { value: 'en' }, createElement(ChartLinesSlotContext, { value: slot },
      createElement(PlanPanel, { account: 'Alpari demo', read, pressed: null, onCopy: () => undefined }))))

  it('draws the module’s part under every plan’s figures, the approximate plan’s too', () => {
    const markup = drawWith(ready([GOLD_PLAN, PREP_PLAN]))
    for (const one of [GOLD_PLAN, PREP_PLAN]) expect(blockOf(markup, one.id)).toContain(`data-slot-lines="${one.id}"`)
    const gold = blockOf(markup, GOLD_PLAN.id)
    expect(gold.indexOf('data-pin-figure="target"')).toBeLessThan(gold.indexOf('data-slot-lines'))
  })

  it('draws nothing of it where no page provides the slot', () => {
    expect(draw(ready([GOLD_PLAN, PREP_PLAN]))).not.toContain('data-slot-lines')
  })
})

/** One plan's `<li>`, so a test reads one block and not its neighbours'. */
const blockOf = (markup: string, id: string): string => {
  const start = markup.indexOf(`data-pin-row="${id}"`)
  return start === -1 ? '' : markup.slice(start, markup.indexOf('</li>', start))
}
const buttonsIn = (markup: string): number => markup.split('<button').length - 1
const copyValuesIn = (markup: string): string[] => [...markup.matchAll(/data-copy-value="([^"]+)"/g)].map((match) => match[1] ?? '')

describe('the panel as drawn', () => {
  const fa = wordsFor(PIN_WORDS, 'fa')
  const risk = wordsFor(RISK_WORDS, 'fa')

  it('says so in one line with no open plan, and offers nothing', () => {
    const markup = draw(ready([]))
    expect(markup).toContain(`>${fa.none}<`)
    expect(markup).not.toContain('data-pin-row')
    expect(buttonsIn(markup)).toBe(0)
  })

  it('draws one plan as one block, each number a button that holds exactly what it copies', () => {
    const markup = draw(ready([GOLD_PLAN]))
    expect(markup.split('data-pin-row=').length - 1).toBe(1)
    expect(copyValuesIn(markup)).toEqual(['1.50', '3358.42', '3352.10', '3371.30'])
    for (const value of copyValuesIn(markup)) expect(markup).toContain(`data-pin-value="true">${value}<`)
    expect(markup).toContain('>PLAY-1 v1<')
    expect(markup).toContain(`>${risk.fields.long}<`)
    expect(markup).toContain(`>${risk.position.entry}<`)
    expect(markup).toContain(`>${fa.heading} <`)
    expect(markup).toContain('>Alpari demo<')
  })

  it('draws three plans in order, the approximate one saying so with no button in its block', () => {
    const markup = draw(ready([GOLD_PLAN, PAIR_PLAN, PREP_PLAN]))
    expect([...markup.matchAll(/data-pin-row="([^"]+)"/g)].map((match) => match[1])).toEqual([GOLD_PLAN.id, PAIR_PLAN.id, PREP_PLAN.id])
    expect(copyValuesIn(markup)).toEqual(['1.50', '3358.42', '3352.10', '3371.30', '0.04', '1.16752', '1.17000', '1.16500'])
    const prep = blockOf(markup, PREP_PLAN.id)
    expect(prep).toContain(fa.approximate)
    expect(buttonsIn(prep)).toBe(0)
    expect(prep).not.toContain('0.30')
  })

  it('draws an empty figure as «—», not a button', () => {
    const markup = draw(ready([{ ...PREP_PLAN, stop_price_scaled: 335_000 }]))
    expect(copyValuesIn(markup)).toEqual(['0.30', '3350.00'])
    expect(markup.split('data-empty="true"').length - 1).toBe(2)
  })

  it('shows no number at all when the read failed — a stale stop must not be pasteable', () => {
    const markup = draw({ state: 'failed' })
    expect(markup).toContain(fa.readFailed)
    expect(buttonsIn(markup)).toBe(0)
  })

  it('says «کپی شد» on the pressed figure only, and for a screen reader', () => {
    const markup = draw(ready([GOLD_PLAN, PAIR_PLAN]), { id: GOLD_PLAN.id, field: 'entry', outcome: 'copied' })
    const gold = blockOf(markup, GOLD_PLAN.id)
    expect(gold).toMatch(new RegExp(`data-pin-figure="entry"[^>]*data-state="copied"[^>]*><span[^>]*>${risk.copy.done}<`))
    expect(gold.split(`>${risk.copy.done}<`).length - 1).toBe(1)
    expect(blockOf(markup, PAIR_PLAN.id)).not.toContain(risk.copy.done)
    expect(markup).toMatch(new RegExp(`role="status"[^>]*>${risk.copy.done}<`))
  })

  it('says «کپی نشد» on a refused figure, with the approved sentence under the list', () => {
    const markup = draw(ready([GOLD_PLAN]), { id: GOLD_PLAN.id, field: 'stop', outcome: 'failed' })
    expect(markup).toMatch(new RegExp(`data-pin-figure="stop"[^>]*data-state="failed"[^>]*><span[^>]*>${fa.notCopied}<`))
    expect(markup).toMatch(new RegExp(`role="alert"[^>]*>${risk.copy.failed}<`))
  })

  it('marks a plan MetaTrader holds, its figures still buttons (his Q3)', () => {
    const markup = draw(ready([{ ...GOLD_PLAN, mt5_ticket: 'ORDER:9001' }]))
    expect(markup).toContain(`>${fa.inMt5}<`)
    expect(copyValuesIn(markup)).toHaveLength(4)
  })

  it('speaks English in English', () => {
    expect(draw(ready([]), null, 'en')).toContain('>No open plan.<')
    expect(draw(ready([PREP_PLAN]), null, 'en')).toContain('Approximate figures — nothing to copy.')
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
