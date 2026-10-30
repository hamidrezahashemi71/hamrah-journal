import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Instrument } from '../../../../shared/schemas/instrument.ts'
import { LanguageContext } from '../../../app/locale/useWords.ts'
import { NoInstruments } from '../../cards/risk/RiskNotices.tsx'
import { NewsPlan } from '../../news-day/NewsPlan.tsx'
import { SizingPanel } from '../../sizing/SizingPanel.tsx'
import { NoInstrumentLine, NoInstrumentScope } from './NoInstrument.tsx'

/**
 * **One root cause, one line, one button** (TERM-1 item 4, D-833) — his first day on 53238766: no instrument on the
 * account, and the day view said four things that are one. Inside the day view's scope, the strip's one line says it
 * and each other place says nothing of its own; the card form, the sync panel, the price alerts and the review say the
 * same one line. Outside it, or before the instruments have loaded, each place says what it always said.
 *
 * Red-proofs, each against this file alone: the scope claiming the cause while the instruments load (null); the sizing
 * panel still saying its own sentence under the cause — each turned a case red.
 */
const ID = '2f1a8e0e-a0d6-4ac3-b644-9d4e072fb803'
const LINE = 'This account’s symbol is not registered yet'
const NONE: readonly Instrument[] = []

const html = (node: ReactNode, instruments: readonly Instrument[] | null | 'outside' = NONE): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: 'en' },
    instruments === 'outside' ? node : createElement(NoInstrumentScope, { accountId: ID, instruments, children: node })))

const SIZING = {
  budget: null, sizing: null, instruments: NONE, accountName: 'Alpari-25K-FeneFX-2step', currency: 'USD',
  weights: { news_active: null, drawdown_active: null }, balanceAtDayStartMinor: null, gates: [], firstTouchWarning: null,
} as unknown as Parameters<typeof SizingPanel>[0]

describe('the root-cause line', () => {
  it('says the cause once, with the one button to the checklist', () => {
    const line = html(createElement(NoInstrumentLine, { place: 'strip' }))
    expect(line).toContain(LINE)
    expect(line).toContain('data-root-cause="no-instrument"')
    expect(line).toContain('Open the checklist')
    expect(line.match(/<button/g)).toHaveLength(1)
  })

  it('claims nothing while the instruments load, or once there is one', () => {
    const line = createElement(NoInstrumentLine, { place: 'strip' })
    expect(html(line, null)).toBe('')
    expect(html(line, [{ symbol: 'XAUUSD' } as Instrument])).toBe('')
    expect(html(line, 'outside')).toBe('')
  })
})

describe('the places that said it four ways', () => {
  it('the sizing panel says nothing of its own under the cause — the strip’s line above says it', () => {
    expect(html(createElement(SizingPanel, SIZING))).toBe('')
    expect(html(createElement(SizingPanel, SIZING), 'outside')).toContain('This account defines no symbol yet, so nothing can be sized.')
  })

  it('the news line says nothing of its own under the cause', () => {
    expect(html(createElement(NewsPlan, { day: undefined }))).toBe('')
    expect(html(createElement(NewsPlan, { day: undefined }), 'outside')).toContain('data-news-plan="unknown"')
  })

  it('a card form says the one line, with its button, instead of its own sentence', () => {
    const form = html(createElement(NoInstruments))
    expect(form).toContain(LINE)
    expect(form).not.toContain('defines no symbol')
  })
})
