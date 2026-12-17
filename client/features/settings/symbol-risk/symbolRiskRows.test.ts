import { describe, expect, it } from 'vitest'

import { framesToSend, readBox, rowChanged, rowVerdict, textsOf, type SymbolRow } from './symbolRiskRows.ts'

/**
 * «ریسک هر نماد»'s rows (RISK-FRAME-1, D-1207): what a box reads as, what a row says, and what a save sends. The figures are
 * test numbers, not his (C14).
 *
 * Red-proofs, each against this file alone: the caution counted at the account's limit itself (`>=`); a row's risk above its
 * cap sent.
 */
const NONE = { risk_per_trade_bp: null, day_loss_max_bp: null }
const row = (symbol: string, perTrade: string, dayCap: string, stored: SymbolRow['stored'] = NONE): SymbolRow => ({ symbol, stored, texts: { perTrade, dayCap } })

describe('a box', () => {
  it.each([
    ['', null], ['  ', null], ['0.5', 50], ['0.50', 50], ['1', 100], ['0.01', 1], ['100', 10_000], [' 2.25 ', 225], ['1,5', 150],
  ])('reads %o as %o', (text, bp) => {
    expect(readBox(text)).toBe(bp)
  })

  it.each(['0', '0.00', '100.01', '0.005', '-1', 'abc', '1.5.0', '½'])('refuses %o', (text) => {
    expect(readBox(text)).toBeUndefined()
  })

  it('shows a stored frame at two decimals, and none as empty', () => {
    expect(textsOf({ risk_per_trade_bp: 50, day_loss_max_bp: 300 })).toEqual({ perTrade: '0.50', dayCap: '3.00' })
    expect(textsOf(NONE)).toEqual({ perTrade: '', dayCap: '' })
  })
})

describe('a row', () => {
  it('sends what it says: both, one alone, or none', () => {
    expect(rowVerdict({ perTrade: '0.5', dayCap: '1' }, 200)).toEqual({ frame: { risk_per_trade_bp: 50, day_loss_max_bp: 100 }, refused: {}, aboveCap: false, aboveAccount: false })
    expect(rowVerdict({ perTrade: '', dayCap: '3' }, 200).frame).toEqual({ risk_per_trade_bp: null, day_loss_max_bp: 300 })
    expect(rowVerdict({ perTrade: '', dayCap: '' }, 200).frame).toEqual(NONE)
  })

  it('cautions a risk above the account’s limit, and still sends it — the account’s applies', () => {
    expect(rowVerdict({ perTrade: '2.5', dayCap: '' }, 200)).toMatchObject({ frame: { risk_per_trade_bp: 250, day_loss_max_bp: null }, aboveAccount: true })
    expect(rowVerdict({ perTrade: '2', dayCap: '' }, 200).aboveAccount).toBe(false) // at the limit is within it
    expect(rowVerdict({ perTrade: '2.5', dayCap: '' }, null).aboveAccount).toBe(false) // no account limit, nothing to be above
  })

  it('refuses a risk above its own day cap — the risk box’s error, and nothing to send', () => {
    expect(rowVerdict({ perTrade: '1.5', dayCap: '1' }, 200)).toEqual({ frame: null, refused: {}, aboveCap: true, aboveAccount: false })
    expect(rowVerdict({ perTrade: '1', dayCap: '1' }, 200).aboveCap).toBe(false)
  })

  it('marks each box that is not a percentage, and sends nothing', () => {
    expect(rowVerdict({ perTrade: 'x', dayCap: '0' }, 200)).toEqual({ frame: null, refused: { perTrade: true, dayCap: true }, aboveCap: false, aboveAccount: false })
    expect(rowVerdict({ perTrade: '3', dayCap: 'x' }, 200)).toEqual({ frame: null, refused: { dayCap: true }, aboveCap: false, aboveAccount: true })
  })

  it('has changed only when what it says differs from what is stored', () => {
    const stored = { risk_per_trade_bp: 50, day_loss_max_bp: null }
    expect(rowChanged({ perTrade: '0.5', dayCap: '' }, stored)).toBe(false)
    expect(rowChanged({ perTrade: '0.50', dayCap: ' ' }, stored)).toBe(false)
    expect(rowChanged({ perTrade: '0.75', dayCap: '' }, stored)).toBe(true)
    expect(rowChanged({ perTrade: '', dayCap: '' }, stored)).toBe(true)
    expect(rowChanged({ perTrade: 'x', dayCap: '' }, stored)).toBe(true)
  })
})

describe('a save', () => {
  it('sends the changed rows only, in the order shown', () => {
    const rows = [row('US500', '0.5', ''), row('XAUUSD', '1', '3', { risk_per_trade_bp: 100, day_loss_max_bp: 300 }), row('EURUSD', '', '2')]
    expect(framesToSend(rows, 200)).toEqual([
      { symbol: 'US500', frame: { risk_per_trade_bp: 50, day_loss_max_bp: null } },
      { symbol: 'EURUSD', frame: { risk_per_trade_bp: null, day_loss_max_bp: 200 } },
    ])
    expect(framesToSend([row('XAUUSD', '1', '3', { risk_per_trade_bp: 100, day_loss_max_bp: 300 })], 200)).toEqual([])
  })

  it('sends nothing while one changed row cannot be sent', () => {
    expect(framesToSend([row('US500', '0.5', ''), row('XAUUSD', '1.5', '1')], 200)).toBeNull()
    expect(framesToSend([row('US500', '0.5', ''), row('XAUUSD', 'abc', '')], 200)).toBeNull()
  })
})
