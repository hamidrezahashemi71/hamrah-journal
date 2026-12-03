import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { parseStatus } from '../../../../shared/chart-indicator/status.ts'
import { LanguageContext, wordsFor } from '../../../app/locale/useWords.ts'
import type { ChartStatusRead } from '../levels/drawn.ts'
import { PLAN_LINES_WORDS } from '../locale/index.ts'
import { chartLinesOf, hundredthsFor, hundredthsOf, hundredthsText, itemsShownOf, overridesWith } from './indicatorItems.ts'
import { ItemControl } from './ItemControl.tsx'
import { itemWordsOf } from './itemWords.ts'
import { createSaveQueue } from './saveQueue.ts'

/**
 * **«اندیکاتور»** (CHART-1, the plan's §2.2; D-1134) — pure helpers and static markup (D-034) on the indicator's own
 * status bytes (the fixture 1.03's `StatusText` is pinned to): one control per declared item, in its order, his override
 * over the chart's value, «طبق ورودی اندیکاتور» under an input's; the charts' lines; the distance as text. The real
 * window and the settings file are `e2e/chart-panel.spec.ts`.
 *
 * Red-proofs, against this file alone: a stale chart's items offered; an override not over the chart's value; a change
 * that drops the rest of the set; a declared item left out; the input's word on his own value; 1.50 read through a float.
 */
const FIXTURE = readFileSync(new URL('../../../../indicator/tests/fixtures/status_96440_XAUUSD_M5.txt', import.meta.url), 'utf8')
const STATUS = parseStatus(FIXTURE)
if (STATUS === null) throw new Error('the status fixture does not read')
const chart = (over: Partial<ChartStatusRead>): ChartStatusRead => ({ ...STATUS, age_ms: 2000, ...over })

describe('the switches, by the indicator’s own declaration', () => {
  it('offers one control per item the freshest running chart declares, in its order', () => {
    const shown = itemsShownOf([chart({})], {})
    expect(shown.map((one) => one.item.key)).toEqual(STATUS.items.map((item) => item.key))
    expect(shown).toHaveLength(19)
  })

  it('puts his override over the chart’s value, and says which are still the input’s', () => {
    const shown = itemsShownOf([chart({})], { prep_or: '0', alert_atr5_h: '200' })
    const of = (key: string) => shown.find((one) => one.item.key === key)
    expect(of('prep_or')).toMatchObject({ value: '0', source: 'file' })
    expect(of('alert_atr5_h')).toMatchObject({ value: '200', source: 'file' })
    expect(of('prep_rn')).toMatchObject({ value: '1', source: 'input' })
    expect(of('day_hl')).toMatchObject({ value: '1', source: 'file' })
  })

  it('offers nothing while no chart is fresh and running — a stale or a stopped one is no declaration', () => {
    expect(itemsShownOf([chart({ age_ms: 15_001 }), chart({ state: 'stopped' })], {})).toEqual([])
    expect(itemsShownOf([], {})).toEqual([])
  })

  it('keeps the whole set on a change: the store keeps what it is given', () => {
    expect(overridesWith({ prep_or: '0' }, 'day_hl', '1')).toEqual({ prep_or: '0', day_hl: '1' })
    expect(overridesWith({ prep_or: '0' }, 'prep_or', '1')).toEqual({ prep_or: '1' })
  })
})

describe('the charts it runs on', () => {
  it('says each chart running, silent past 15 s, or removed', () => {
    const lines = chartLinesOf([chart({ timeframe: 'M5' }), chart({ timeframe: 'M1', age_ms: 20_000 }), chart({ symbol: 'US30', state: 'stopped', age_ms: 60_000 })])
    expect(lines.map((line) => [line.symbol, line.timeframe, line.state])).toEqual([['US30', 'M5', 'stopped'], ['XAUUSD', 'M1', 'silent'], ['XAUUSD', 'M5', 'running']])
  })
})

describe('the distance, as text', () => {
  it('reads hundredths as he types them, never through a float', () => {
    expect(hundredthsText('150')).toBe('1.50')
    expect(hundredthsText('25')).toBe('0.25')
    expect(hundredthsOf('1.5')).toBe('150')
    expect(hundredthsOf('2')).toBe('200')
    expect(hundredthsOf('0.25')).toBe('25')
    expect(hundredthsOf('1.505')).toBeNull()
    expect(hundredthsOf('x')).toBeNull()
  })

  it('takes only what the indicator will: within the item’s least and most, and on its step (the review of commit 10)', () => {
    const distance = { min: 25, max: 300, step: 25 }
    expect(hundredthsFor('1.25', distance)).toBe('125')
    expect(hundredthsFor('3', distance)).toBe('300')
    expect(hundredthsFor('1.30', distance), 'off its step: 1.03 would keep its input').toBeNull()
    expect(hundredthsFor('0.20', distance)).toBeNull()
    expect(hundredthsFor('3.25', distance)).toBeNull()
    expect(hundredthsFor('1.30', { min: null, max: null, step: null })).toBe('130')
  })
})

describe('his saves, one after another', () => {
  it('sends each set only after the one before it answered, in his order — a failed one stops none (the review of commit 10)', async () => {
    const sent: string[] = []
    const answers: (() => void)[] = []
    const put = (value: string): Promise<void> => new Promise<void>((resolve, reject) => {
      sent.push(value)
      answers.push(value === 'b' ? () => { reject(new Error('refused')) } : resolve)
    })
    const save = createSaveQueue(put)
    const done = [save('a'), save('b').catch(() => 'failed'), save('c')]
    await new Promise((resolve) => { setTimeout(resolve, 0) })
    expect(sent).toEqual(['a'])
    answers[0]?.()
    await new Promise((resolve) => { setTimeout(resolve, 0) })
    expect(sent).toEqual(['a', 'b'])
    answers[1]?.()
    await new Promise((resolve) => { setTimeout(resolve, 0) })
    expect(sent).toEqual(['a', 'b', 'c'])
    answers[2]?.()
    expect(await Promise.all(done)).toEqual([undefined, 'failed', undefined])
  })
})

describe('an item’s name', () => {
  const fa = wordsFor(PLAN_LINES_WORDS, 'fa')
  it('is the locale’s for an item it knows, the indicator’s own for any other — a later switch needs no change here', () => {
    expect(itemWordsOf(fa.item, { key: 'day_hl', label: 'Today\'s high and low (live)' }).label).toBe(fa.item.day_hl)
    expect(itemWordsOf(fa.item, { key: 'prep_pdh_pdl', label: 'PDH and PDL' }).label).toBe('PDH and PDL')
    expect(itemWordsOf(fa.item, { key: 'level_text', label: 'x' }).choice('typed')).toBe(fa.item.level_text_typed)
    expect(itemWordsOf(fa.item, { key: 'some_new', label: 'New' }).choice('a')).toBe('a')
  })
})

const draw = (key: string, overrides: Readonly<Record<string, string>> = {}): string => {
  const shown = itemsShownOf([chart({})], overrides).find((one) => one.item.key === key)
  if (shown === undefined) throw new Error(key)
  return renderToStaticMarkup(createElement(LanguageContext, { value: 'fa' }, createElement(ItemControl, { shown, busy: false, onChange: () => undefined })))
}

describe('a control, as drawn', () => {
  const fa = wordsFor(PLAN_LINES_WORDS, 'fa')
  it('draws a flag as a checkbox, ticked by its value, and says when it is the input’s', () => {
    expect(draw('prep_or')).toMatch(/type="checkbox"[^>]*checked=""/)
    expect(draw('prep_or')).toContain(fa.ind.fromInput)
    expect(draw('prep_or', { prep_or: '0' })).not.toMatch(/checked=""/)
    expect(draw('prep_or', { prep_or: '0' })).not.toContain(fa.ind.fromInput)
  })

  it('draws the distance as the stepper’s text, a colour as its well, a choice as its select', () => {
    expect(draw('alert_atr5_h')).toContain('value="1.50"')
    expect(draw('color_level_r')).toMatch(/type="color"[^>]*value="#ff69b4"/)
    expect(draw('level_text')).toContain(`>${fa.item.level_text_price}<`)
  })
})
