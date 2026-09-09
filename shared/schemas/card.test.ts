import { describe, expect, it } from 'vitest'

import { CardSchema } from './card.ts'

const validRow = {
  id: '0f1c2f4e-6b7a-4d3e-8a91-2c5d7e9f0a1b',
  account_id: '11112f4e-6b7a-4d3e-8a91-2c5d7e9f0a1b',
  day: '2026-09-09',
  kind: 'ANALYSIS',
  occurred_at: '2026-09-09T23:30:00+03:30',
  timeframe: 'M15',
  body: 'EURUSD sweeping the Asia high.',
  profit_minor: null,
  loss_minor: null,
  sort_index: 0,
  created_at: '2026-09-09T23:30:00+03:30',
  updated_at: '2026-09-09T23:30:00+03:30',
}

describe('CardSchema', () => {
  it('accepts a well-formed row', () => {
    expect(CardSchema.safeParse(validRow).success).toBe(true)
  })

  it('accepts a RESULT row carrying its money columns', () => {
    const result = {
      ...validRow,
      kind: 'RESULT',
      timeframe: null,
      profit_minor: 125_00,
      loss_minor: 0,
    }
    expect(CardSchema.safeParse(result).success).toBe(true)
  })

  it.each([
    { field: 'kind', value: 'REVIEW', why: 'not a registered card kind' },
    { field: 'day', value: '2026-09-31', why: '31 September does not exist' },
    { field: 'day', value: '2026-9-9', why: 'the DB CHECK GLOB would reject this shape too' },
    { field: 'occurred_at', value: '2026-09-09T23:30:00', why: 'an instant without an offset' },
    { field: 'timeframe', value: 'M2', why: 'not a real timeframe' },
    { field: 'profit_minor', value: 12.5, why: 'money is never a fraction of a minor unit' },
    { field: 'sort_index', value: -1, why: 'sort indexes start at zero' },
  ])('rejects $field = $value — $why', ({ field, value }) => {
    expect(CardSchema.safeParse({ ...validRow, [field]: value }).success).toBe(false)
  })

  /**
   * The two kind-conditional CHECK constraints in SPEC.md §3. These are not written out
   * here — they are read off the registry, so a fifth card kind needs no edit in this file.
   */
  describe('the kind-conditional columns, as the DB CHECKs define them', () => {
    it.each([
      {
        why: 'a NOTE carries no timeframe',
        row: { ...validRow, kind: 'NOTE', timeframe: 'M15' },
      },
      {
        why: 'a NOTE carries no money',
        row: { ...validRow, kind: 'NOTE', timeframe: null, profit_minor: 500, loss_minor: 0 },
      },
      {
        why: 'an ANALYSIS carries no money',
        row: { ...validRow, profit_minor: 500, loss_minor: 0 },
      },
      {
        why: 'a RESULT carries no timeframe',
        row: { ...validRow, kind: 'RESULT', timeframe: 'M15', profit_minor: 0, loss_minor: 0 },
      },
      {
        why: 'a RESULT must have both money columns, not NULL',
        row: { ...validRow, kind: 'RESULT', timeframe: null },
      },
      {
        why: 'a RESULT must have loss_minor too',
        row: { ...validRow, kind: 'RESULT', timeframe: null, profit_minor: 500 },
      },
      {
        why: 'a RESULT records a loss in loss_minor, never as a negative profit',
        row: { ...validRow, kind: 'RESULT', timeframe: null, profit_minor: -500, loss_minor: 0 },
      },
    ])('rejects a row where $why', ({ row }) => {
      expect(CardSchema.safeParse(row).success).toBe(false)
    })

    it.each([
      { why: 'an ANALYSIS may have no timeframe', row: { ...validRow, timeframe: null } },
      { why: 'a TRADE may have one', row: { ...validRow, kind: 'TRADE', timeframe: 'H1' } },
      {
        why: 'a NOTE has neither',
        row: { ...validRow, kind: 'NOTE', timeframe: null },
      },
    ])('accepts a row where $why', ({ row }) => {
      expect(CardSchema.safeParse(row).success).toBe(true)
    })
  })

  it('rejects an unknown column, the way the table would', () => {
    expect(CardSchema.safeParse({ ...validRow, hashtag: '#analysis' }).success).toBe(false)
  })

  it('has no hashtag column — the hashtag is a rendering of kind (SPEC.md §3)', () => {
    expect(Object.keys(CardSchema.shape)).not.toContain('hashtag')
  })
})
