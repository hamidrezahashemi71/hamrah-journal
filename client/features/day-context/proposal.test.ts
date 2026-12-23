import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { ContextProposalRow } from '../../../shared/schemas/signal.ts'
import type { Language } from '../../app/language.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { moveText, newerReadingThan, proposalShown, ratioText } from './proposal.ts'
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
/** A call of the day, at 10:30 — the proposal's symbol's unless it says another, or none (from before 0095). */
const called = (context: 'UP' | 'DOWN' | 'RANGE', symbol: string | null = 'XAUUSD') => ({ context, set_at: '2026-10-09T10:30:00+03:30', symbol })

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
    expect(proposalShown(ROW, [], true)).toEqual({ state: 'proposed', label: 'UP', symbol: 'XAUUSD', ratio: '0.77', move: '11.9', accept: { context: 'UP', note: '', source: 'PROPOSAL', symbol: 'XAUUSD' } })
    expect(proposalShown(ROW, [called('RANGE')], true)).toMatchObject({ accept: { context: 'UP', note: '', source: 'PROPOSAL', symbol: 'XAUUSD' } })
    // DAY-SYMBOLS-1 (D-1216): the accept is a call about the symbol whose bars the proposal read — never another's.
    expect(proposalShown({ ...ROW, symbol: 'US500' }, [], true)).toMatchObject({ symbol: 'US500', accept: { symbol: 'US500' } })
  })

  it('weighs only the proposal’s own symbol’s calls — another symbol’s is never its answer, one from before 0095 is (D-1218)', () => {
    expect(proposalShown(ROW, [called('UP', 'US30')], true)).toMatchObject({ accept: { context: 'UP', symbol: 'XAUUSD' } })
    expect(proposalShown(ROW, [called('UP'), called('RANGE', 'US30')], true)).toMatchObject({ accept: null })
    expect(proposalShown(ROW, [called('UP', null)], true)).toMatchObject({ accept: null })
  })

  it('offers nothing when his call in force is already it, or the day takes none, or nothing is proposed', () => {
    expect(proposalShown(ROW, [called('UP')], true)).toMatchObject({ accept: null })
    expect(proposalShown(ROW, [], false)).toMatchObject({ accept: null })
    expect(proposalShown(UNKNOWN, [], true)).toEqual({ state: 'unknown' })
    expect(proposalShown(null, [], true)).toBeNull()
  })
})

/**
 * **A structure offer is withdrawn once a newer reading exists** (UX-12 item 3, his note #N-86QQX item 3, screenshot 2;
 * D-1093). His day: the 09:30 proposal read «ترند صعودی», the 11:40 re-check read «رنج» and he adopted it — and the
 * morning's «پذیرفتن» was still offered, because the call in force («رنج») differed from the proposal. Every instant is
 * written here with its own offset; none is read from a clock.
 */
describe('the press only for the newest reading', () => {
  const MORNING = { computed_at: '2026-11-23T10:00:04+03:30', symbol: 'XAUUSD' } // the morning proposal's moment, with his offset
  const recheck = (measured: string, symbol: string | null = 'XAUUSD') => ({ source: 'RECHECK' as const, measured_at: measured, symbol })
  const owner = { source: 'OWNER' as const, measured_at: null, symbol: 'XAUUSD' }

  it('sees the re-check he adopted after the proposal as the newer reading', () => {
    expect(newerReadingThan(MORNING, [owner, recheck('2026-11-23T11:40:12+03:30')], false)).toBe(true)
  })

  it('compares instants, not strings — the same moment written at another offset is not newer', () => {
    expect(newerReadingThan(MORNING, [recheck('2026-11-23T06:30:04+00:00')], false)).toBe(false)
    expect(newerReadingThan(MORNING, [recheck('2026-11-23T06:30:05+00:00')], false)).toBe(true)
  })

  it('counts only a re-check on the proposal’s own symbol, or one from before 0095 that names none (D-1218)', () => {
    expect(newerReadingThan(MORNING, [recheck('2026-11-23T11:40:12+03:30', 'US30')], false)).toBe(false)
    expect(newerReadingThan(MORNING, [recheck('2026-11-23T11:40:12+03:30', null)], false)).toBe(true)
  })

  it('sees a re-check measured on screen now as newer, adopted or not', () => {
    expect(newerReadingThan(MORNING, [], true)).toBe(true)
  })

  it('leaves the proposal newest when only his own calls followed it, or nothing did', () => {
    expect(newerReadingThan(MORNING, [owner], false)).toBe(false)
    expect(newerReadingThan(MORNING, [], false)).toBe(false)
    expect(newerReadingThan(null, [recheck('2026-11-23T11:40:12+03:30')], true)).toBe(false)
  })

  it('draws the morning’s line with no «پذیرفتن» after the 11:40 re-check made the day «رنج» — the line itself stays', () => {
    expect(proposalShown(ROW, [called('RANGE')], true, true)).toMatchObject({ state: 'proposed', label: 'UP', accept: null })
    const markup = html('fa', ROW, [called('RANGE')], true, true)
    expect(markup).toContain('پیشنهاد: ترند صعودی')
    expect(markup).not.toContain('<button')
  })

  it('still offers it while it is the newest reading and differs from the call in force', () => {
    expect(proposalShown(ROW, [called('RANGE')], true, false)).toMatchObject({ accept: { context: 'UP', note: '', source: 'PROPOSAL' } })
  })
})

describe('the line', () => {
  it('says «پیشنهاد: ترند صعودی (XAUUSD · 0.77 · 11.9 ATR)» with «پذیرفتن» — the symbol it read and the figures in a left-to-right isolate', () => {
    const markup = html('fa', ROW, [], true)
    expect(markup).toContain('پیشنهاد: ترند صعودی')
    expect(markup).toContain('<bdi dir="ltr" class="tabular">(XAUUSD · 0.77 · 11.9 ATR)</bdi>')
    expect(markup).toContain('پذیرفتن')
    expect(markup).toContain('data-context-proposal="UP"')
  })

  it('says a DOWN day and a RANGE day in his words, in English too', () => {
    expect(html('fa', { ...ROW, label: 'DOWN', ratio_bp: -8_210 }, [], true)).toContain('ترند نزولی')
    expect(html('en', { ...ROW, label: 'RANGE', ratio_bp: 3_312, move_atr_hundredths: 240 }, [], true)).toContain('Proposal: range')
  })

  it('says «نامعلوم» with no figures and no press', () => {
    const markup = html('fa', UNKNOWN, [], true)
    expect(markup).toContain('پیشنهاد: نامعلوم (کمتر از 60 کندل M5)')
    expect(markup).not.toContain('<button')
  })

  it('draws no press when the call in force is the proposal\'s, and nothing at all with no proposal', () => {
    expect(html('fa', ROW, [called('UP')], true)).not.toContain('<button')
    expect(html('fa', null, [], true)).toBe('')
  })
})
