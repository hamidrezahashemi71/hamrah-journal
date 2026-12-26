import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { DayContext, DayContextsView } from '../../../shared/schemas/day-context.ts'
import type { ContextProposalRow } from '../../../shared/schemas/signal.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import type { Resource } from '../../app/useResource.ts'
import { ContextToggle } from './ContextToggle.tsx'

/**
 * **«ساختار روز», one row per symbol of the day** (DAY-SYMBOLS-1, D-1218), as static markup (D-034). A day naming one
 * symbol draws one row, no wrapper — with no symbol cell on an account that defines one instrument, naming its symbol on
 * one that defines more (D-1250); a day naming two draws two rows, the label once, each row its
 * own symbol's call, and the proposal with its «پذیرفتن» and the re-check on the proposal's symbol's row only.
 *
 * Red-proofs, against this file alone: a one-instrument account drawing the symbol cell (plan §8, 9); a day of one symbol
 * on an account with two instruments drawing none (D-1250).
 */
const DAY = '2026-12-15'
const ACCOUNT = '2f1a8e0e-a0d6-4ac3-b644-9d4e072fb803'
const PROPOSAL: ContextProposalRow = {
  id: 'b8a5f2a6-0e3c-4c51-9a1f-5d7d3c0e9a11', account_id: ACCOUNT, broker_day: DAY, symbol: 'US500',
  label: 'UP', ratio_bp: 7_712, move_atr_hundredths: 1_190, m5_bars: 102, computed_at: `${DAY}T10:00:04+03:30`,
}
const call = (n: number, context: DayContext['context'], symbol: string | null): DayContext => ({
  id: `00000000-0000-4000-8000-00000000000${String(n)}`, account_id: ACCOUNT, day: DAY, context, set_at: `${DAY}T10:0${String(n)}:00+03:30`,
  note: '', source: 'OWNER', measured_at: null, symbol,
})
const view = (symbols: string[], over: Partial<DayContextsView> = {}): DayContextsView => ({ day: DAY, rows: [], refused: null, proposal: null, symbols, several_defined: symbols.length > 1, ...over })
const html = (data: DayContextsView): string => {
  const calls: Resource<DayContextsView | null> = { data, error: null, loading: false, reload: () => undefined }
  return renderToStaticMarkup(createElement(LanguageContext, { value: 'fa' }, createElement(ContextToggle, { accountId: ACCOUNT, day: DAY, calls })))
}
const count = (markup: string, part: string): number => markup.split(part).length - 1
/** The markup of the row drawn for `symbol`, up to the next row. */
const rowOf = (markup: string, symbol: string): string => markup.slice(markup.indexOf(`data-context-symbol="${symbol}"`)).split('data-context-symbol="')[1] ?? ''

describe('a day naming one symbol, on an account with one instrument', () => {
  it('draws today’s row: one row, no symbol cell, no wrapper, the group named by the label alone', () => {
    const one = html(view(['XAUUSD'], { proposal: { ...PROPOSAL, symbol: 'XAUUSD' } }))
    expect(count(one, 'data-day-context=')).toBe(1)
    expect(one).not.toContain('data-context-symbol')
    expect(one).not.toContain('data-context-rows')
    expect(one).toContain('aria-label="ساختار روز"')
    expect(count(one, 'data-context-accept')).toBe(1)
  })

  it('draws the same row while the view has not loaded, or for an account that defines nothing', () => {
    for (const markup of [html(view([])), renderToStaticMarkup(createElement(LanguageContext, { value: 'fa' }, createElement(ContextToggle, { accountId: ACCOUNT, day: DAY, calls: { data: null, error: null, loading: true, reload: () => undefined } })))]) {
      expect(count(markup, 'data-day-context=')).toBe(1)
      expect(markup).not.toContain('data-context-symbol')
    }
  })
})

describe('a day naming one symbol, on an account that defines more than one instrument (D-1250)', () => {
  const lone = html(view(['XAUUSD'], { several_defined: true, proposal: { ...PROPOSAL, symbol: 'XAUUSD' }, rows: [call(1, 'DOWN', 'XAUUSD')] }))

  it('draws one row that names its symbol, with no wrapper', () => {
    expect(count(lone, 'data-day-context=')).toBe(1)
    expect(count(lone, 'data-context-symbol-cell')).toBe(1)
    expect(lone).toContain('data-day-context="DOWN" data-context-symbol="XAUUSD"')
    expect(lone).toContain('aria-label="ساختار روز XAUUSD"')
    expect(count(lone, '>ساختار روز<')).toBe(1)
    expect(lone).not.toContain('data-context-rows')
  })

  it('is the one-instrument account’s row but for the symbol: its cell, its two names and its column', () => {
    const bare = html(view(['XAUUSD'], { proposal: { ...PROPOSAL, symbol: 'XAUUSD' }, rows: [call(1, 'DOWN', 'XAUUSD')] }))
    const unnamed = lone
      .replace(/<bdi[^>]*data-context-symbol-cell[^>]*>XAUUSD<\/bdi>/, '')
      .replace(' data-context-symbol="XAUUSD"', '')
      .replace('aria-label="ساختار روز XAUUSD"', 'aria-label="ساختار روز"')
      .replace(/^(<div class="[^" ]+) [^"]+"/, '$1"')
    expect(unnamed).toBe(bare)
  })

  it('draws no symbol cell when the day has no symbol to name', () => {
    expect(html(view([], { several_defined: true }))).not.toContain('data-context-symbol')
  })
})

describe('a day naming two symbols', () => {
  const two = html(view(['XAUUSD', 'US500'], { proposal: PROPOSAL, rows: [call(1, 'DOWN', 'XAUUSD')] }))

  it('draws two rows in the view’s order, each with its symbol, the label once', () => {
    expect(count(two, 'data-day-context=')).toBe(2)
    expect(two.indexOf('data-context-symbol="XAUUSD"')).toBeLessThan(two.indexOf('data-context-symbol="US500"'))
    expect(count(two, 'data-context-symbol-cell')).toBe(2)
    expect(count(two, '>ساختار روز<')).toBe(1)
    expect(two).toContain('aria-label="ساختار روز XAUUSD"')
    expect(two).toContain('aria-label="ساختار روز US500"')
  })

  it('shows each row its own symbol’s call — another symbol’s never', () => {
    expect(two).toContain('data-day-context="DOWN" data-context-symbol="XAUUSD"')
    expect(two).toContain('data-day-context="UNSET" data-context-symbol="US500"')
  })

  it('draws the proposal, its «پذیرفتن» and the re-check on the proposal’s symbol’s row only', () => {
    expect(count(two, 'data-context-proposal=')).toBe(1)
    expect(count(two, 'data-context-accept')).toBe(1)
    expect(count(two, 'data-context-recheck-press')).toBe(1)
    expect(rowOf(two, 'XAUUSD')).not.toContain('data-context-proposal')
    expect(rowOf(two, 'US500')).toContain('data-context-accept')
  })

  it('shows a call from before the symbols, which names none, on every row', () => {
    const old = html(view(['XAUUSD', 'US500'], { rows: [call(1, 'RANGE', null)] }))
    expect(old).toContain('data-day-context="RANGE" data-context-symbol="XAUUSD"')
    expect(old).toContain('data-day-context="RANGE" data-context-symbol="US500"')
  })
})
