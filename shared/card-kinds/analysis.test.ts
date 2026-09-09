import { describe, expect, it } from 'vitest'

import { AnalysisPayloadSchema } from './analysis.ts'

describe('the ANALYSIS payload', () => {
  it('accepts a body with a timeframe', () => {
    const parsed = AnalysisPayloadSchema.safeParse({
      body: 'EURUSD sweeping the Asia high.',
      timeframe: 'M15',
    })
    expect(parsed.success).toBe(true)
  })

  it('accepts no timeframe — the column is nullable', () => {
    expect(AnalysisPayloadSchema.safeParse({ body: 'No chart yet.', timeframe: null }).success).toBe(
      true,
    )
  })

  it('accepts an empty body — the column defaults to empty and images may be the point', () => {
    expect(AnalysisPayloadSchema.safeParse({ body: '', timeframe: null }).success).toBe(true)
  })

  it('rejects a timeframe that is not on the list', () => {
    expect(AnalysisPayloadSchema.safeParse({ body: '', timeframe: 'M2' }).success).toBe(false)
  })

  it('rejects money — only RESULT carries it, exactly as the DB CHECK says', () => {
    const withMoney = { body: '', timeframe: null, profit_minor: 100 }
    expect(AnalysisPayloadSchema.safeParse(withMoney).success).toBe(false)
  })
})
