import { DirectionProvider } from '@radix-ui/react-direction'
import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { DayHeat, HeatDay } from '../../../../shared/schemas/day-heat.ts'
import { LanguageContext } from '../../../app/locale/useWords.ts'
import { HeatGrid } from './HeatGrid.tsx'
import { HeatSummary } from './HeatSummary.tsx'
import { lookOf, stepOf } from './look.ts'
import { windowOf } from './range.ts'

/**
 * **What a cell wears, what it says, and what the eye hides** (HEATMAP-1, D-1233) — pure, and static markup (D-034). The
 * dialog itself is `e2e/heatmap.spec.ts`.
 *
 * Red-proofs, against this file alone after a green no-op: each step edge moved by one; the side read off the rounded
 * percent; a flat day as a day with no trade; a day with no start coloured; the net drawn while the eye is shut; a
 * second cell in the Tab order; the percent without its sign.
 */
const D = '2026-11-24' // a Tuesday
const heat = (over: Partial<HeatDay> = {}): HeatDay => ({ day: D, trades_n: 3, wins_n: 2, losses_n: 1, net_minor: 7_700, start_minor: 1_000_000, pnl_minor: 7_700, pnl_bp: 77, ...over })
const html = (element: ReactElement): string => renderToStaticMarkup(createElement(LanguageContext, { value: 'en' }, createElement(DirectionProvider, { dir: 'ltr' }, element)))

describe('a cell’s strength', () => {
  it('steps at 0.25, 0.5, 1 and 1.5 percent, the same on either side', () => {
    const steps = [0, 24, 25, 49, 50, 99, 100, 149, 150, 5_000].map(stepOf)
    expect(steps).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5])
    expect([-24, -25, -50, -100, -150].map(stepOf)).toEqual([1, 2, 3, 4, 5])
  })

  it('takes its side from the money: a loss that rounds to 0.00% is a loss, not a flat day', () => {
    expect(lookOf(heat())).toBe('profit-3')
    expect(lookOf(heat({ pnl_minor: -7_700, pnl_bp: -77 }))).toBe('loss-3')
    expect(lookOf(heat({ pnl_minor: -4, pnl_bp: 0 }))).toBe('loss-1')
  })

  it('tells a flat day, a day with no trade and a day with no start apart', () => {
    expect(lookOf(heat({ pnl_minor: 0, pnl_bp: 0 }))).toBe('flat')
    expect(lookOf(undefined)).toBe('none')
    expect(lookOf(heat({ trades_n: 0, wins_n: 0, losses_n: 0, net_minor: null, pnl_minor: 0, pnl_bp: 0 }))).toBe('none')
    expect(lookOf(heat({ start_minor: 0, pnl_bp: null }))).toBe('unmeasured')
    // A trade of another day closed on this one: no trade here, and a result all the same.
    expect(lookOf(heat({ trades_n: 0, wins_n: 0, losses_n: 0, net_minor: null }))).toBe('profit-3')
  })
})

describe('the grid', () => {
  const grid = (days: readonly HeatDay[] | null): string => html(createElement(HeatGrid, {
    range: windowOf('2026-12'), days: days === null ? null : new Map(days.map((one) => [one.day, one])), pageDay: D, active: D, onActive: () => undefined, onPick: () => undefined, ref: null,
  }))
  const cell = (markup: string, day: string): string => markup.split('<button').find((part) => part.includes(`data-heat-day="${day}"`)) ?? ''
  /** A figure in a label stands between two direction marks. */
  const plain = (text: string): string => text.replaceAll(/[\u2066\u2069]/g, '')

  it('names each cell with its date, weekday, trades and signed percent', () => {
    expect(plain(cell(grid([heat()]), D))).toContain('aria-label="Tuesday · 24 Nov (3 آذر) · 3 trades · 2 won · 1 lost · +0.77%"')
    expect(plain(cell(grid([heat({ pnl_minor: -7_700, pnl_bp: -77 })]), D))).toContain('· −0.77%"')
    expect(cell(grid([heat()]), '2026-11-25')).toContain('· No trade"')
  })

  it('says why a day has no colour', () => {
    const drawn = cell(grid([heat({ start_minor: 0, pnl_bp: null })]), D)
    expect(drawn).toContain('data-look="unmeasured"')
    expect(drawn).toContain('this day has no balance to start from')
  })

  it('keeps one cell in the Tab order and marks the page’s day; while the read is on its way no cell is coloured', () => {
    const drawn = grid([heat()])
    expect(drawn.match(/tabindex="0"/g)).toHaveLength(1)
    expect(cell(drawn, D)).toMatch(/tabindex="0".*aria-current="date"/)
    expect(grid(null)).not.toMatch(/data-look="(?!none)/)
  })
})

describe('the sums over the grid', () => {
  const read: DayHeat = {
    from: '2026-07-01', to: '2026-12-31', currency: 'USD', days: [heat()],
    totals: { trades_n: 12, wins_n: 7, losses_n: 4, win_rate: { n: 11, wins_n: 7, bp: 6_364 }, net_minor: -12_345 },
    best: { day: D, pnl_bp: 210 }, worst: null,
  }
  const said = (known: DayHeat | null, money: 'shown' | 'hidden'): Record<string, string> => Object.fromEntries(
    [...html(createElement(HeatSummary, { heat: known, money })).matchAll(/data-heat-figure="([\w-]+)">.*?<dd[^>]*>(.*?)<\/dd>/g)].map((one) => [one[1] ?? '', (one[2] ?? '').replaceAll(/<[^>]+>/g, '')]))

  it('writes the read’s own figures', () => {
    expect(said(read, 'shown')).toEqual({ trades: '12', wins: '7', losses: '4', 'win-rate': '63.64%', net: '−123.45 USD', best: '+2.10% 24 Nov', worst: '—' })
  })

  it('hides the money and keeps the percents while the eye is shut', () => {
    expect(said(read, 'hidden')).toEqual({ ...said(read, 'shown'), net: '••••' })
  })

  it('says nothing before the read, never zero', () => {
    expect(new Set(Object.values(said(null, 'shown')))).toEqual(new Set(['…']))
  })
})
