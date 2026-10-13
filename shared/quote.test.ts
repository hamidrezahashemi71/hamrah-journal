import { describe, expect, it } from 'vitest'

import { BrokerQuoteSchema, entryAgainstQuote, QUOTE_MAX_AGE_SECONDS, quoteAgeNow, quoteAnswer, type BrokerQuote, type PresentQuote } from './quote.ts'

/**
 * **A quote is shown only while it is the account's own, at its own scale, and fresh** (PLAN-1 item 5;
 * ADDENDUM_live_quotes.md §5: "a test where the connection stops and the displayed price must vanish").
 *
 * FeneFX's three-decimal gold, worked by hand. The broker's clock is +03:00 (180 minutes): at the journal's
 * 2026-10-13 09:00:00Z the broker's clock reads 12:00:00. MetaTrader encodes that wall clock as seconds since the
 * epoch as if it were UTC — `BROKER_NOON` below, built from the wall clock itself rather than typed as a number.
 *
 * | his entry | side | quote | difference |
 * |---|---|---|---|
 * | buy at 4150.000 | Ask 4150.371 | 4150000 − 4150371 | −371: 0.371 below the Ask |
 * | sell at 4151.000 | Bid 4150.125 | 4151000 − 4150125 | +875: 0.875 above the Bid |
 *
 * Red-proofs, each a mutation of `quote.ts` run against this file alone, each red: the quote's own time ignored (every
 * quote "now"); the ten-second ceiling raised; a quote of another login shown; a quote at another scale than the
 * definition's shown; a side with no price shown; an offset assumed where none was measured; the page's age not
 * counting on from the read; a buy compared with the Bid.
 */
const NOW = new Date('2026-10-13T09:00:00Z')
const READ_AT = '2026-10-13T12:30:00+03:30'
const OFFSET = 180
/** 12:00:00 on the broker's clock, encoded as MetaTrader encodes it: seconds since the epoch as if it were UTC. */
const BROKER_NOON = Date.UTC(2026, 9, 13, 12, 0, 0) / 1000

const quote = (more: Partial<BrokerQuote> = {}): BrokerQuote => ({
  symbol: 'XAUUSD', price_scale: 1000, bid_scaled: 4_150_125, ask_scaled: 4_150_371, quote_time: BROKER_NOON, account_login: 96_938, server: 'FeneFX-Server', ...more,
})
const answered = (more: Partial<Parameters<typeof quoteAnswer>[0]> = {}) =>
  quoteAnswer({ quote: quote(), accountLogin: 96_938, definitionScale: 1000, brokerOffsetMinutes: OFFSET, now: NOW, readAt: READ_AT, ...more })

describe('quoteAnswer', () => {
  it('is the two prices at the symbol’s own scale, with the quote’s age, when everything holds', () => {
    expect(answered()).toEqual({ state: 'present', symbol: 'XAUUSD', price_scale: 1000, bid_scaled: 4_150_125, ask_scaled: 4_150_371, age_seconds: 0, read_at: READ_AT })
    expect(answered({ quote: quote({ quote_time: BROKER_NOON - 7 }) })).toMatchObject({ state: 'present', age_seconds: 7 })
  })

  it('measures the age from the quote’s own time, on the broker’s clock — a closed market is stale however fresh the read', () => {
    expect(QUOTE_MAX_AGE_SECONDS).toBe(10)
    expect(answered({ quote: quote({ quote_time: BROKER_NOON - 10 }) })).toMatchObject({ state: 'present', age_seconds: 10 })
    expect(answered({ quote: quote({ quote_time: BROKER_NOON - 11 }) })).toEqual({ state: 'absent', reason: 'stale' })
    // Friday's last quote, read on Sunday: read this instant, two days old.
    expect(answered({ quote: quote({ quote_time: BROKER_NOON - 2 * 86_400 }) })).toEqual({ state: 'absent', reason: 'stale' })
  })

  it('is no quote without a measured clock, or on a clock that is plainly not the broker’s', () => {
    expect(answered({ brokerOffsetMinutes: null })).toEqual({ state: 'absent', reason: 'no-clock' })
    // A second or two early is the whole-second stamp; an hour early is another offset altogether.
    expect(answered({ quote: quote({ quote_time: BROKER_NOON + 2 }) })).toMatchObject({ state: 'present', age_seconds: 0 })
    expect(answered({ quote: quote({ quote_time: BROKER_NOON + 3_600 }) })).toEqual({ state: 'absent', reason: 'no-clock' })
  })

  it('is no quote for another account’s terminal, or an account linked to none', () => {
    expect(answered({ accountLogin: 53_196_379 })).toEqual({ state: 'absent', reason: 'other-account' })
    expect(answered({ accountLogin: null })).toEqual({ state: 'absent', reason: 'other-account' })
  })

  it('is no quote for a symbol the account does not define, or defines at another scale', () => {
    expect(answered({ definitionScale: null })).toEqual({ state: 'absent', reason: 'undefined-symbol' })
    // Alpari's two-decimal row against FeneFX's three-decimal quote: the same integers would be a different price.
    expect(answered({ definitionScale: 100 })).toEqual({ state: 'absent', reason: 'scale' })
  })

  it('is no quote when either side has no price', () => {
    expect(answered({ quote: quote({ bid_scaled: null }) })).toEqual({ state: 'absent', reason: 'no-price' })
    expect(answered({ quote: quote({ ask_scaled: null }) })).toEqual({ state: 'absent', reason: 'no-price' })
  })

  it('reads a two-decimal quote for a two-decimal definition as readily', () => {
    const alpari = quote({ price_scale: 100, bid_scaled: 415_012, ask_scaled: 415_037, account_login: 53_196_379 })
    expect(answered({ quote: alpari, accountLogin: 53_196_379, definitionScale: 100 })).toMatchObject({ state: 'present', price_scale: 100, bid_scaled: 415_012 })
  })
})

describe('BrokerQuoteSchema', () => {
  it('takes the connector’s answer and nothing more', () => {
    expect(BrokerQuoteSchema.safeParse(quote()).success).toBe(true)
    expect(BrokerQuoteSchema.safeParse(quote({ bid_scaled: null, ask_scaled: null })).success).toBe(true)
    expect(BrokerQuoteSchema.safeParse({ ...quote(), last_scaled: 4_150_200 }).success).toBe(false)
    expect(BrokerQuoteSchema.safeParse({ ...quote(), bid_scaled: 0 }).success).toBe(false)
  })
})

describe('quoteAgeNow — the page counting on from the read', () => {
  const shown: Pick<PresentQuote, 'age_seconds' | 'read_at'> = { age_seconds: 2, read_at: READ_AT }
  const after = (seconds: number): number => Date.parse(READ_AT) + seconds * 1000

  it('is the age at the read plus the time since', () => {
    expect(quoteAgeNow(shown, after(0))).toBe(2)
    expect(quoteAgeNow(shown, after(5))).toBe(7)
    expect(quoteAgeNow(shown, after(8))).toBe(10)
  })

  /** The addendum's own test: the reads stop, and the price must vanish — not grey out, not stand. */
  it('is nothing once that passes ten seconds: a connection that stopped cannot leave a price standing', () => {
    expect(quoteAgeNow(shown, after(9))).toBeNull()
    expect(quoteAgeNow(shown, after(3_600))).toBeNull()
  })

  it('is nothing on a clock that went backwards since the read, or a read instant that is not one', () => {
    expect(quoteAgeNow(shown, after(-5))).toBeNull()
    expect(quoteAgeNow({ age_seconds: 0, read_at: 'not an instant' }, after(0))).toBeNull()
  })
})

describe('entryAgainstQuote', () => {
  const sides = { bid_scaled: 4_150_125, ask_scaled: 4_150_371 }

  it('compares a buy with the Ask and a sell with the Bid, in the symbol’s own integers', () => {
    expect(entryAgainstQuote('LONG', 4_150_000, sides)).toEqual({ side: 'ASK', difference_scaled: -371 })
    expect(entryAgainstQuote('SHORT', 4_151_000, sides)).toEqual({ side: 'BID', difference_scaled: 875 })
  })

  it('is zero at the quote itself', () => {
    expect(entryAgainstQuote('LONG', 4_150_371, sides).difference_scaled).toBe(0)
    expect(entryAgainstQuote('SHORT', 4_150_125, sides).difference_scaled).toBe(0)
  })

  it('is the same arithmetic at two decimals: a unit there is a cent', () => {
    expect(entryAgainstQuote('LONG', 415_000, { bid_scaled: 415_012, ask_scaled: 415_037 })).toEqual({ side: 'ASK', difference_scaled: -37 })
  })
})
