import { describe, expect, it } from 'vitest'

import type { PresentQuote } from '../../../shared/quote.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { fillingSide, lastSymbolKey, openingSymbol, quoteEntryText, quoteText, readLastSymbol, writeLastSymbol } from './entryFromQuote.ts'

/**
 * **What the calculator's entry is started with, and which symbol it opens on** (D-537). Figures by hand.
 *
 * The same gold quote on two brokers — a filled box is text at the account's own decimals, and must parse back to the
 * integer the quote held:
 *
 * | account | decimals | scale | bid_scaled | ask_scaled | Bid | Ask |
 * |---|---|---|---|---|---|---|
 * | Alpari | 2 | 100 | 439450 | 439480 | 4394.50 | 4394.80 |
 * | FeneFX | 3 | 1000 | 4150125 | 4150371 | 4150.125 | 4150.371 |
 *
 * Red-proofs, mutations of `entryFromQuote.ts` run against this file alone, each turning its own case red: a buy
 * filled from the Bid; the text formatted at a fixed two decimals; a quote that is absent answered with an empty
 * string rather than null; a remembered symbol the account does not define offered; the key not carrying the account.
 * (Preferring the last symbol over the account's only one is not a mutation: with one row the two cannot differ.)
 */
const quote = (price_scale: 100 | 1000, bid_scaled: number, ask_scaled: number): PresentQuote => ({
  state: 'present', symbol: 'XAUUSD', price_scale, bid_scaled, ask_scaled, age_seconds: 1, read_at: '2026-10-13T12:00:00+03:30',
})
const ALPARI = quote(100, 439_450, 439_480)
const FENEFX = quote(1000, 4_150_125, 4_150_371)

describe('the entry a quote fills', () => {
  it('is the Ask for a buy and the Bid for a sell', () => {
    expect(fillingSide('LONG')).toBe('ASK')
    expect(fillingSide('SHORT')).toBe('BID')
    expect(quoteEntryText('LONG', ALPARI)).toBe('4394.80')
    expect(quoteEntryText('SHORT', ALPARI)).toBe('4394.50')
  })

  it('is written at the symbol’s own decimals — two on one broker, three on another', () => {
    expect(quoteEntryText('LONG', FENEFX)).toBe('4150.371')
    expect(quoteEntryText('SHORT', FENEFX)).toBe('4150.125')
    // A price that ends in zeros keeps them: the box shows the scale, not the shortest number.
    expect(quoteText('BID', quote(1000, 4_150_000, 4_150_300))).toBe('4150.000')
    expect(quoteText('ASK', quote(100, 439_400, 439_500))).toBe('4395.00')
  })

  it('is nothing at all without a quote — never an empty price', () => {
    expect(quoteEntryText('LONG', null)).toBeNull()
    expect(quoteEntryText('SHORT', null)).toBeNull()
  })
})

describe('the symbol the calculator opens on', () => {
  const row = (symbol: string): Instrument => ({ symbol, account_id: 'account-1' }) as Instrument
  const BOTH = [row('US30'), row('XAUUSD')]

  it('is the account’s only symbol, whatever was used last', () => {
    expect(openingSymbol([row('XAUUSD')], null)).toBe('XAUUSD')
    expect(openingSymbol([row('XAUUSD')], 'US30')).toBe('XAUUSD')
  })

  it('is the one used last when the account defines several — and none when none was', () => {
    expect(openingSymbol(BOTH, 'XAUUSD')).toBe('XAUUSD')
    expect(openingSymbol(BOTH, 'US30')).toBe('US30')
    expect(openingSymbol(BOTH, null)).toBeNull()
  })

  it('is none when the one used last is not a symbol this account defines', () => {
    expect(openingSymbol(BOTH, 'BTCUSD')).toBeNull()
    expect(openingSymbol([], 'XAUUSD')).toBeNull()
  })
})

describe('where the last symbol is remembered', () => {
  const memory = () => {
    const held = new Map<string, string>()
    return { held, storage: () => ({ getItem: (key: string) => held.get(key) ?? null, setItem: (key: string, value: string) => { held.set(key, value) } }) }
  }
  const refusing = (): never => { throw new Error('private window') }

  it('is per account, and reads back what was written', () => {
    const { held, storage } = memory()
    writeLastSymbol(storage, 'account-1', 'XAUUSD')
    writeLastSymbol(storage, 'account-2', 'US30')
    expect([...held.keys()]).toEqual([lastSymbolKey('account-1'), lastSymbolKey('account-2')])
    expect(readLastSymbol(storage, 'account-1')).toBe('XAUUSD')
    expect(readLastSymbol(storage, 'account-2')).toBe('US30')
    expect(readLastSymbol(storage, 'account-3')).toBeNull()
  })

  it('is nothing with no account, and silent when the browser refuses storage', () => {
    const { held, storage } = memory()
    writeLastSymbol(storage, undefined, 'XAUUSD')
    expect(held.size).toBe(0)
    expect(readLastSymbol(storage, undefined)).toBeNull()
    expect(readLastSymbol(refusing, 'account-1')).toBeNull()
    expect(() => { writeLastSymbol(refusing, 'account-1', 'XAUUSD') }).not.toThrow()
  })
})
