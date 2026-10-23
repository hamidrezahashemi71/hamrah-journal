import { describe, expect, it } from 'vitest'

import { AccountSchema, CreateAccountInputSchema, UpdateAccountInputSchema } from './account.ts'

const validRow = {
  id: '0f1c2f4e-6b7a-4d3e-8a91-2c5d7e9f0a1b',
  name: 'Prop challenge',
  account_type: 'PROP',
  broker: 'FTMO',
  currency: 'USD',
  opened_on: '2026-09-01',
  initial_balance_minor: 1_000_000,
  created_at: '2026-09-01T09:00:00+03:30',
  updated_at: '2026-09-01T09:00:00+03:30',
}

describe('AccountSchema', () => {
  it('accepts a well-formed row', () => {
    expect(AccountSchema.safeParse(validRow).success).toBe(true)
  })

  it.each([
    { field: 'account_type', value: 'REAL', why: 'not one of DEMO/LIVE/PROP/SIM' },
    { field: 'initial_balance_minor', value: 10_000.5, why: 'money is never a fraction of a minor unit' },
    { field: 'opened_on', value: '2026-09-31', why: '31 September does not exist' },
    { field: 'created_at', value: '2026-09-01T09:00:00', why: 'an instant without an offset' },
    { field: 'name', value: '', why: 'an account with no name' },
    { field: 'broker', value: '   ', why: 'whitespace is not a broker' },
    { field: 'currency', value: 'usd', why: 'currency codes are uppercase' },
  ])('rejects $field = $value — $why', ({ field, value }) => {
    expect(AccountSchema.safeParse({ ...validRow, [field]: value }).success).toBe(false)
  })

  it('rejects an unknown column, the way the table would', () => {
    expect(AccountSchema.safeParse({ ...validRow, balance_minor: 500 }).success).toBe(false)
  })
})

describe('CreateAccountInputSchema', () => {
  const validInput = {
    name: 'Live account',
    account_type: 'LIVE',
    broker: 'IC Markets',
    opened_on: '2026-09-09',
    initial_balance_minor: 250_000,
  }

  it('defaults the currency to USD when it is omitted', () => {
    const parsed = CreateAccountInputSchema.parse(validInput)
    expect(parsed.currency).toBe('USD')
  })

  it('trims the name', () => {
    const parsed = CreateAccountInputSchema.parse({ ...validInput, name: '  Live account  ' })
    expect(parsed.name).toBe('Live account')
  })

  it.each(['id', 'created_at', 'updated_at'])(
    'rejects a client-supplied %s — the server owns it',
    (field) => {
      const withServerField = { ...validInput, [field]: '0f1c2f4e-6b7a-4d3e-8a91-2c5d7e9f0a1b' }
      expect(CreateAccountInputSchema.safeParse(withServerField).success).toBe(false)
    },
  )
})

describe('UpdateAccountInputSchema', () => {
  it('accepts a single changed field', () => {
    expect(UpdateAccountInputSchema.safeParse({ broker: 'Pepperstone' }).success).toBe(true)
  })

  it('still validates the fields it is given', () => {
    expect(UpdateAccountInputSchema.safeParse({ initial_balance_minor: 1.5 }).success).toBe(false)
  })
})
