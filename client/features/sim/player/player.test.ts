import { createElement, Fragment, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { PlayerView } from '../../../../shared/sim/player/api.ts'
import { LanguageContext } from '../../../app/locale/useWords.ts'
import en from './locale/en.ts'
import fa from './locale/fa.ts'
import { MechanicalBadge } from './MechanicalBadge.tsx'
import { dayLine } from './PlayerSwitch.tsx'
import { variantOf } from './twin.ts'

/**
 * **The mechanical player on the page** (SIM-4): the played day's one quiet line — money first, R after (R5), an R it
 * cannot say left out — and its cards drawn as the player's: «مکانیکی» where his actions would be, nothing of his on
 * them (P5). Words: FARSI_COPY_REVIEW §106, PROPOSED.
 */
const view = (day: PlayerView['day']): PlayerView => ({ self: 'OWNER', twin_id: null, on: true, no_risk_pct: false, day, currency: 'USD' })
/** The line as drawn, and its words — where a figure is isolated (BIDI-1, D-1157) the sentence still reads as it did. */
const drawn = (node: ReactNode): string => renderToStaticMarkup(createElement(Fragment, null, node))
const said = (node: ReactNode): string => drawn(node).replace(/<[^>]+>/g, '')

describe('the day\'s line', () => {
  it('says its money, then its R, then its trades — in his words and in English', () => {
    expect(said(dayLine(view({ trades: 3, closed: 3, net_minor: 14_000, r_hundredths: 140 }), fa))).toBe('مکانیکی: +140.00 USD · +1.40R · 3 معامله')
    expect(said(dayLine(view({ trades: 1, closed: 1, net_minor: -9_988, r_hundredths: -100 }), en))).toBe('Mechanical: -99.88 USD · -1.00R · 1 trade')
  })

  it('isolates each signed figure left to right in the Farsi line — its money with its code, its R (BIDI-1, D-1157)', () => {
    const line = drawn(dayLine(view({ trades: 2, closed: 1, net_minor: -12_050, r_hundredths: -120 }), fa))
    for (const figure of ['-120.50 USD', '-1.20R']) expect(line).toContain(`<bdi dir="ltr">${figure}</bdi>`)
  })

  it('names the trades still open, leaves out an R it cannot say, says a day with none, and nothing with no twin', () => {
    expect(said(dayLine(view({ trades: 2, closed: 1, net_minor: 19_861, r_hundredths: null }), fa))).toBe('مکانیکی: +198.61 USD · 2 معامله (1 باز)')
    expect(dayLine(view({ trades: 0, closed: 0, net_minor: 0, r_hundredths: null }), fa)).toBe('مکانیکی: معامله‌ای نبود')
    expect(dayLine(view(null), fa)).toBeNull()
  })
})

describe('the day\'s cards, as the player\'s', () => {
  it('are the twin\'s the switch last named, and no other account\'s', () => {
    expect(variantOf('twin', 'twin')).toBe('mechanical')
    expect(variantOf('twin', 'his')).toBe('own')
    expect(variantOf(null, 'his')).toBe('own')
  })

  it('carry «مکانیکی» where his actions would be — a word, no control', () => {
    const markup = renderToStaticMarkup(createElement(LanguageContext, { value: 'fa' }, createElement(MechanicalBadge)))
    expect(markup).toContain('data-mechanical-badge')
    expect(markup).toContain('>مکانیکی</span>')
    expect(markup).not.toMatch(/<button|<input|<a /)
  })
})
