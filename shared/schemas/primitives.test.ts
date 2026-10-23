import { describe, expect, it } from 'vitest'

import {
  AccountTypeSchema,
  CurrencySchema,
  IdSchema,
  IsoInstantSchema,
  LocalDaySchema,
  MinorAmountSchema,
  TimeframeSchema,
} from './primitives.ts'

const accepts = (schema: { safeParse: (v: unknown) => { success: boolean } }, value: unknown) =>
  schema.safeParse(value).success

describe('LocalDaySchema', () => {
  it.each([
    ['2026-09-09', 'an ordinary day'],
    ['2024-02-29', '29 February in a leap year'],
    ['2026-01-01', 'the first of January'],
    ['2026-12-31', 'the last of December'],
  ])('accepts %s — %s', (value) => {
    expect(accepts(LocalDaySchema, value)).toBe(true)
  })

  it.each([
    ['2026-2-9', 'month and day not zero-padded'],
    ['09/09/2026', 'the other date order entirely'],
    ['2026-02-30', '30 February is not a real date'],
    ['2023-02-29', '2023 is not a leap year'],
    ['2026-13-01', 'there is no thirteenth month'],
    ['2026-00-10', 'there is no zeroth month'],
    ['2026-09-00', 'there is no zeroth day'],
    ['2026-09-09T10:00:00', 'a day is not an instant'],
    ['', 'empty'],
  ])('rejects %s — %s', (value) => {
    expect(accepts(LocalDaySchema, value)).toBe(false)
  })
})

describe('IsoInstantSchema', () => {
  it.each([
    ['2026-09-09T23:30:00+03:30', 'Tehran, with its offset'],
    ['2026-09-09T20:00:00Z', 'UTC'],
    ['2026-09-09T20:00:00.123Z', 'with milliseconds'],
    ['2026-09-09T12:00:00-05:00', 'a negative offset'],
  ])('accepts %s — %s', (value) => {
    expect(accepts(IsoInstantSchema, value)).toBe(true)
  })

  it.each([
    ['2026-09-09T23:30:00', 'no offset — the original local moment is unrecoverable'],
    ['2026-09-09', 'a day is not an instant'],
    ['2026-09-09 23:30:00+03:30', 'space instead of T'],
    ['not a date', 'not a date'],
  ])('rejects %s — %s', (value) => {
    expect(accepts(IsoInstantSchema, value)).toBe(false)
  })
})

describe('MinorAmountSchema', () => {
  it.each([0, -500, 123456, 1234])('accepts the integer %i', (value) => {
    expect(accepts(MinorAmountSchema, value)).toBe(true)
  })

  it.each([
    { value: 12.34, why: 'money is integer minor units, never a fraction of one' },
    { value: 0.1, why: 'the classic float' },
    { value: Number.NaN, why: 'NaN' },
    { value: Number.POSITIVE_INFINITY, why: 'Infinity' },
    { value: '100', why: 'a numeric string is not a number' },
    { value: null, why: 'null' },
  ])('rejects $value — $why', ({ value }) => {
    expect(accepts(MinorAmountSchema, value)).toBe(false)
  })
})

describe('AccountTypeSchema', () => {
  it.each(['DEMO', 'LIVE', 'PROP', 'SIM'])('accepts %s — mirrors the DB CHECK (SIM since 0045)', (value) => {
    expect(accepts(AccountTypeSchema, value)).toBe(true)
  })

  it.each(['REAL', 'demo', 'sim', ''])('rejects %s', (value) => {
    expect(accepts(AccountTypeSchema, value)).toBe(false)
  })
})

describe('TimeframeSchema', () => {
  it.each(['M1', 'M5', 'M15', 'M45', 'H1', 'H4', 'D1', 'W1'])('accepts %s', (value) => {
    expect(accepts(TimeframeSchema, value)).toBe(true)
  })

  it.each(['M2', 'm15', 'H2', '15m', ''])('rejects %s', (value) => {
    expect(accepts(TimeframeSchema, value)).toBe(false)
  })
})

describe('CurrencySchema', () => {
  it.each(['USD', 'EUR', 'IRR'])('accepts %s', (value) => {
    expect(accepts(CurrencySchema, value)).toBe(true)
  })

  it.each(['usd', 'US', 'USDD', ''])('rejects %s', (value) => {
    expect(accepts(CurrencySchema, value)).toBe(false)
  })
})

describe('IdSchema', () => {
  it('accepts a generated UUID', () => {
    expect(accepts(IdSchema, '0f1c2f4e-6b7a-4d3e-8a91-2c5d7e9f0a1b')).toBe(true)
  })

  it.each([
    ['', 'empty'],
    ['abc', 'not a UUID'],
    ['0f1c2f4e6b7a4d3e8a912c5d7e9f0a1b', 'unhyphenated'],
  ])('rejects %s — %s', (value) => {
    expect(accepts(IdSchema, value)).toBe(false)
  })
})
