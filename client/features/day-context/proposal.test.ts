import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { ContextProposalRow } from '../../../shared/schemas/signal.ts'
import type { Language } from '../../app/language.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { moveText, proposalShown, ratioText } from './proposal.ts'
import { ProposalLine } from './ProposalLine.tsx'

/**
 * **The 09:30 proposal on CTX-1's control** (SIG-A item 1, D-855): its words and figures, and the one-click accept —
 * offered only while the day takes a call that is not already the proposal's, and always a normal call with no reason.
 */
const ROW: ContextProposalRow = {
  id: 'b8a5f2a6-0e3c-4c51-9a1f-5d7d3c0e9a11', account_id: '2f1a8e0e-a0d6-4ac3-b644-9d4e072fb803', broker_day: '2026-10-09', symbol: 'XAUUSD',
  label: 'UP', ratio_bp: 7_712, move_atr_hundredths: 1_190, m5_bars: 101, computed_at: '2026-10-09T10:00:04+03:30',
}
const UNKNOWN: ContextProposalRow = { ...ROW, label: 'UNKNOWN', ratio_bp: null, move_atr_hundredths: null, m5_bars: 41 }

const html = (language: Language, ...args: Parameters<typeof proposalShown>): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(ProposalLine, { shown: proposalShown(...args), disabled: false, onAccept: () => undefined })))

describe('the figures', () => {
  it('reads the ratio to hundredths and the move to tenths, a half away from zero, signs kept', () => {
    expect([ratioText(7_712), ratioText(-8_210), ratioText(3_350), ratioText(-3_350), ratioText(-40), ratioText(0)]).toEqual(['0.77', '-0.82', '0.34', '-0.34', '0.00', '0.00'])
    expect([moveText(1_190), moveText(124), moveText(0), moveText(300)]).toEqual(['11.9', '1.2', '0.0', '3.0'])
  })
})

describe('the one-click accept — a normal call, offered only when it changes something', () => {
  it('offers the proposal\'s label with no reason while the day takes a call', () => {
    expect(proposalShown(ROW, null, true)).toEqual({ state: 'proposed', label: 'UP', symbol: 'XAUUSD', ratio: '0.77', move: '11.9', accept: { context: 'UP', note: '', source: 'PROPOSAL' } })
    expect(proposalShown(ROW, 'RANGE', true)).toMatchObject({ accept: { context: 'UP', note: '', source: 'PROPOSAL' } })
  })

  it('offers nothing when his call in force is already it, or the day takes none, or nothing is proposed', () => {
    expect(proposalShown(ROW, 'UP', true)).toMatchObject({ accept: null })
    expect(proposalShown(ROW, null, false)).toMatchObject({ accept: null })
    expect(proposalShown(UNKNOWN, null, true)).toEqual({ state: 'unknown' })
    expect(proposalShown(null, null, true)).toBeNull()
  })
})

describe('the line', () => {
  it('says «پیشنهاد: ترند صعودی (XAUUSD · 0.77 · 11.9 ATR)» with «پذیرفتن» — the symbol it read and the figures in a left-to-right isolate', () => {
    const markup = html('fa', ROW, null, true)
    expect(markup).toContain('پیشنهاد: ترند صعودی')
    expect(markup).toContain('<bdi dir="ltr" class="tabular">(XAUUSD · 0.77 · 11.9 ATR)</bdi>')
    expect(markup).toContain('پذیرفتن')
    expect(markup).toContain('data-context-proposal="UP"')
  })

  it('says a DOWN day and a RANGE day in his words, in English too', () => {
    expect(html('fa', { ...ROW, label: 'DOWN', ratio_bp: -8_210 }, null, true)).toContain('ترند نزولی')
    expect(html('en', { ...ROW, label: 'RANGE', ratio_bp: 3_312, move_atr_hundredths: 240 }, null, true)).toContain('Proposal: range')
  })

  it('says «نامعلوم» with no figures and no press', () => {
    const markup = html('fa', UNKNOWN, null, true)
    expect(markup).toContain('پیشنهاد: نامعلوم (کمتر از 60 میلهٔ M5)')
    expect(markup).not.toContain('<button')
  })

  it('draws no press when the call in force is the proposal\'s, and nothing at all with no proposal', () => {
    expect(html('fa', ROW, 'UP', true)).not.toContain('<button')
    expect(html('fa', null, null, true)).toBe('')
  })
})
