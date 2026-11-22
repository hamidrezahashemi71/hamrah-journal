import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { CardShell } from '../../../../design/CardShell.tsx'
import { planGroundOf, type PlanGroundFacts } from './ground.ts'

/**
 * **A plan's ground** (UX-11 items 16 and 17, D-1065; no DOM layer, D-034): a plan whose order is in MetaTrader breathes;
 * one whose trade closed whole wears its net's sign; everything else is plain — an inactive plan, a breakeven, a trade
 * still open, a veiled day, an unsent plan. Red-proofs, this file alone: the veil clause dropped (the veiled case red);
 * the trade's precedence over the order dropped (the filled-and-held case red).
 */
const OPEN_PLAN: PlanGroundFacts = { inactive: false, order: 'none', outcome: { state: 'none' }, veiled: false }
const closed = (net_minor: number): PlanGroundFacts['outcome'] => ({ state: 'closed', net_minor, last_day: '2026-11-20' })

describe('which ground a plan wears', () => {
  it('breathes while its order is in MetaTrader — the list’s reading of the journal’s order, his hold or the sync’s ticket', () => {
    expect(planGroundOf({ ...OPEN_PLAN, order: 'live' })).toBe('breathing')
    expect(planGroundOf(OPEN_PLAN), 'an open plan not yet sent stays still').toBe('plain')
  })

  it('wears its trade’s outcome once closed whole — and none at breakeven, his answer', () => {
    expect(planGroundOf({ ...OPEN_PLAN, outcome: closed(12_550) })).toBe('profit')
    expect(planGroundOf({ ...OPEN_PLAN, outcome: closed(-3_700) })).toBe('loss')
    expect(planGroundOf({ ...OPEN_PLAN, outcome: closed(0) })).toBe('plain')
  })

  it('is plain while the trade is open, while the day’s balance is veiled, and on a plan that no longer acts', () => {
    expect(planGroundOf({ ...OPEN_PLAN, outcome: { state: 'open' } })).toBe('plain')
    expect(planGroundOf({ ...OPEN_PLAN, outcome: closed(12_550), veiled: true })).toBe('plain')
    expect(planGroundOf({ ...OPEN_PLAN, inactive: true, order: 'live' })).toBe('plain')
  })

  it('stops breathing at the fill, even while a hold outlives it', () => {
    expect(planGroundOf({ ...OPEN_PLAN, order: 'live', outcome: { state: 'open' } })).toBe('plain')
    expect(planGroundOf({ ...OPEN_PLAN, order: 'live', outcome: closed(500) })).toBe('profit')
  })
})

describe('the shell’s grounds', () => {
  const shell = (ground?: 'plain' | 'breathing' | 'profit' | 'loss'): string =>
    renderToStaticMarkup(createElement(CardShell, { kind: { id: 'PLAN', name: 'Plan', accent: 'kind-plan' }, time: '10:42', children: 'OR-H buy', ...(ground === undefined ? {} : { ground }) }))

  it('names the ground it was given, and plain — said or not — exactly as before', () => {
    for (const ground of ['breathing', 'profit', 'loss'] as const) expect(shell(ground)).toContain(`data-ground="${ground}"`)
    expect(shell()).toBe(shell('plain'))
    expect(shell()).not.toContain('data-ground')
  })

  it('breathes only where motion is allowed, holds the hover ground still where it is not, and rests under the pointer', () => {
    const css = fs.readFileSync(fileURLToPath(new URL('../../../../design/CardShell.module.css', import.meta.url)), 'utf8').replaceAll('\r\n', '\n')
    const block = (media: string): string => css.split(`@media (prefers-reduced-motion: ${media})`)[1]?.split(/\n}\n/)[0] ?? ''
    expect(block('no-preference')).toMatch(/\[data-ground='breathing'\][^}]*animation: card-breathe/)
    expect(block('reduce')).toMatch(/\[data-ground='breathing'\][^}]*background: var\(--bg-surface\)/)
    expect(block('reduce')).not.toContain('animation: card-breathe')
    expect(css).toMatch(/\[data-ground='breathing'\]:hover \{\s*animation: none;/)
  })
})
