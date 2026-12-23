import { describe, expect, it } from 'vitest'

import { daySymbols, type DaySymbolFacts } from './day-symbols.ts'

/**
 * **The symbols a day has** (DAY-SYMBOLS-1, D-1218): what the day names, of what the account defines, the day's own
 * first; one symbol by the two fallbacks when the day names none; none for an account that defines nothing.
 *
 * Red-proof (plan §8, 8), against this file alone: the rule keeping a symbol the account does not define, or giving none
 * to an account with definitions and no card.
 */
const BOTH = ['XAUUSD', 'US30'] // as every test account defines them: gold first
const facts = (over: Partial<DaySymbolFacts>): DaySymbolFacts => ({ proposal: null, named: [], latest: null, defined: BOTH, ...over })

describe('what the day names', () => {
  it('takes each fact alone: the proposal, a prep run, a call, a card', () => {
    expect(daySymbols(facts({ proposal: 'US30' }))).toEqual(['US30'])
    expect(daySymbols(facts({ named: ['US30'] }))).toEqual(['US30'])
    expect(daySymbols(facts({ named: [null, 'US30', 'US30'] }))).toEqual(['US30'])
  })

  it('drops a symbol the account does not define, even when it is all the day names', () => {
    expect(daySymbols(facts({ named: ['EURUSD', 'US30'] }))).toEqual(['US30'])
    expect(daySymbols(facts({ proposal: 'EURUSD', named: ['EURUSD'] }))).toEqual(['XAUUSD'])
  })

  it('puts the day’s own symbol first, the proposal’s before the 2026-10-28 rule’s, the others alphabetically', () => {
    const defined = ['XAUUSD', 'US500', 'US30', 'EURUSD']
    expect(daySymbols(facts({ defined, proposal: 'XAUUSD', named: ['US500', 'EURUSD', 'US30'] }))).toEqual(['XAUUSD', 'EURUSD', 'US30', 'US500'])
    expect(daySymbols(facts({ defined, proposal: 'US500', latest: 'XAUUSD', named: ['XAUUSD'] }))).toEqual(['US500', 'XAUUSD'])
    expect(daySymbols(facts({ defined, latest: 'US500', named: ['XAUUSD', 'US500'] }))).toEqual(['US500', 'XAUUSD'])
  })

  it('reads the 2026-10-28 rule’s symbol first only when the day names it — otherwise every name alphabetically', () => {
    expect(daySymbols(facts({ latest: 'XAUUSD', named: ['US30'] }))).toEqual(['US30'])
    expect(daySymbols(facts({ defined: ['XAUUSD', 'US500', 'US30'], latest: 'XAUUSD', named: ['US500', 'US30'] }))).toEqual(['US30', 'US500'])
  })

  it('gives one symbol when the day names one', () => {
    expect(daySymbols(facts({ proposal: 'XAUUSD', latest: 'XAUUSD', named: ['XAUUSD', 'XAUUSD'] }))).toEqual(['XAUUSD'])
  })
})

describe('a day that names none', () => {
  it('takes the 2026-10-28 rule’s symbol', () => {
    expect(daySymbols(facts({ latest: 'US30' }))).toEqual(['US30'])
  })

  it('takes the account’s first definition when that rule says none — every fresh account, two definitions and no card', () => {
    expect(daySymbols(facts({}))).toEqual(['XAUUSD'])
    expect(daySymbols(facts({ defined: ['US30', 'XAUUSD'] }))).toEqual(['US30'])
  })

  it('never takes a symbol of the rule’s that the account no longer defines', () => {
    expect(daySymbols(facts({ latest: 'EURUSD' }))).toEqual(['XAUUSD'])
  })

  it('gives none to an account that defines nothing, whatever the day names', () => {
    expect(daySymbols(facts({ defined: [], proposal: 'XAUUSD', named: ['US30'], latest: 'XAUUSD' }))).toEqual([])
  })
})
