import { describe, expect, it } from 'vitest'

import { parseBrokerAccount } from './brokerAccount.ts'

/**
 * Hand-written expectations (SPEC.md §6). `53080421` is his real Alpari demo login, so the accepted case
 * is the one the app actually meets.
 */
describe('reading a broker account number a person typed', () => {
  it('takes a real login', () => {
    expect(parseBrokerAccount('53080421')).toEqual({ ok: true, value: 53_080_421 })
  })

  it('ignores the space around it, which a paste brings with it', () => {
    expect(parseBrokerAccount('  53080421 ')).toEqual({ ok: true, value: 53_080_421 })
  })

  /**
   * **Empty means unbound, not zero** — the state every account starts in, and the one the sync's
   * question exists to move out of. `0` would be a different claim, and the DDL refuses it.
   */
  it('reads an empty box as unbound', () => {
    expect(parseBrokerAccount('')).toEqual({ ok: true, value: null })
    expect(parseBrokerAccount('   ')).toEqual({ ok: true, value: null })
  })

  /**
   * Each of these is something a person could plausibly type or paste, and none of them is an account
   * number. Deliberately stricter than "something `Number` can read": `Number('5.3e7')` is 53000000,
   * which would bind the account to a login he never typed.
   */
  it.each([
    ['a thousands separator', '53,080,421'],
    ['a space inside', '5308 0421'],
    ['scientific notation', '5.3e7'],
    ['a decimal point', '53080421.0'],
    ['a sign', '+53080421'],
    ['a negative', '-53080421'],
    ['zero', '0'],
    ['letters', 'Alpari 53080421'],
    ['a hex-looking value', '0x3299CD5'],
  ])('refuses %s', (_case, text) => {
    expect(parseBrokerAccount(text)).toEqual({ ok: false })
  })

  /** Past 2^53 the digits stop being exact, and a login that is not exact is a different login. */
  it('refuses a number too large to hold exactly', () => {
    expect(parseBrokerAccount('9007199254740993')).toEqual({ ok: false })
  })
})
