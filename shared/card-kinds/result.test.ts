import { describe, expect, it } from 'vitest'

import { ResultPayloadSchema } from './result.ts'

/** The only kind that moves the balance, so the only one whose payload holds money. */
describe('the RESULT payload', () => {
  it('accepts a profit of 125.00 as 12500 minor units', () => {
    const parsed = ResultPayloadSchema.safeParse({
      body: 'Closed at the London high.',
      profit_minor: 12_500,
      loss_minor: 0,
    })
    expect(parsed.success).toBe(true)
  })

  it('accepts a flat day — both sides zero', () => {
    expect(
      ResultPayloadSchema.safeParse({ body: '', profit_minor: 0, loss_minor: 0 }).success,
    ).toBe(true)
  })

  it.each([
    { field: 'profit_minor', value: -1, why: 'a loss is recorded in loss_minor, never as a negative profit' },
    { field: 'loss_minor', value: -1, why: 'both columns are magnitudes; the sign lives in which column it is' },
    { field: 'profit_minor', value: 125.5, why: 'money is an integer number of minor units' },
    { field: 'loss_minor', value: 12.34, why: 'money is an integer number of minor units' },
  ])('rejects $field = $value — $why', ({ field, value }) => {
    const payload = { body: '', profit_minor: 0, loss_minor: 0, [field]: value }
    expect(ResultPayloadSchema.safeParse(payload).success).toBe(false)
  })

  it.each(['profit_minor', 'loss_minor'])('requires %s — the DB CHECK requires it too', (field) => {
    const payload: Record<string, unknown> = { body: '', profit_minor: 0, loss_minor: 0 }
    delete payload[field]
    expect(ResultPayloadSchema.safeParse(payload).success).toBe(false)
  })

  it('rejects a timeframe — the DB CHECK allows one only on ANALYSIS and TRADE', () => {
    const withTimeframe = { body: '', profit_minor: 0, loss_minor: 0, timeframe: 'M15' }
    expect(ResultPayloadSchema.safeParse(withTimeframe).success).toBe(false)
  })
})
