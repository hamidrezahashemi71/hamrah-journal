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

  it('takes «نمایش روی چارت» on a #plan only, as 0065’s CHECK does (PLAN-LINES-1, D-961)', () => {
    const plan = { ...validRow, kind: 'PLAN', timeframe: null, symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 439_412 }
    expect(CardSchema.safeParse({ ...plan, show_on_chart: 1 }).success).toBe(true)
    expect(CardSchema.safeParse({ ...validRow, show_on_chart: 0 }).success).toBe(true)
    const analysis = CardSchema.safeParse({ ...validRow, show_on_chart: 1 })
    expect(analysis.success).toBe(false)
    expect(analysis.error?.issues.map((issue) => issue.path.join('.'))).toEqual(['show_on_chart'])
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

  /**
   * **A row written before migration 0002 must still parse**, and the columns it has never heard
   * of must come back as null.
   *
   * `validRow` above is exactly such a row — it names none of the position columns — so every
   * assertion in this file is already leaning on this. It gets its own test because the property
   * is one `.default(null)` away from being lost, and the place it would be lost is a restore: a
   * backup's `journal.json` holds rows written by whatever schema was current when it was taken,
   * and D-074 validates the whole file before touching anything. Without the defaults, the backup
   * he reaches for *because* something went wrong would itself be refused.
   */
  it('fills a pre-0002 row’s missing columns with null rather than refusing it', () => {
    const parsed = CardSchema.parse(validRow)

    expect(parsed.symbol).toBeNull()
    expect(parsed.direction).toBeNull()
    expect(parsed.entry_price_scaled).toBeNull()
    expect(parsed.stop_price_scaled).toBeNull()
    expect(parsed.target_price_scaled).toBeNull()
    expect(parsed.volume_lots_hundredths).toBeNull()
    expect(parsed.risk_input_mode).toBeNull()
    expect(parsed.risk_pct_bp).toBeNull()
    expect(parsed.balance_at_plan_minor).toBeNull()
    expect(parsed.plan_source).toBeNull()
    expect(parsed.from_plan_card_id).toBeNull()
  })

  /**
   * The position, and the one rule about it that is not bookkeeping.
   *
   * A stop on the wrong side of the entry is not an unusual trade — it is two numbers reversed,
   * and `stopDistanceScaled` takes an absolute value, so it cannot tell. Every figure derived from
   * them comes out confidently wrong: the lot size, the money at risk, the R:R.
   */
  describe('the position columns', () => {
    const position = {
      ...validRow,
      kind: 'TRADE',
      symbol: 'XAUUSD',
      direction: 'LONG',
      entry_price_scaled: 439_412,
      stop_price_scaled: 438_941,
      target_price_scaled: 440_354,
      volume_lots_hundredths: 2,
      risk_input_mode: 'PERCENT',
      risk_pct_bp: 100,
      balance_at_plan_minor: 1_000_000,
    }

    it('accepts a complete LONG', () => {
      expect(CardSchema.safeParse(position).success).toBe(true)
    })

    it('accepts a complete SHORT', () => {
      const short = {
        ...position,
        direction: 'SHORT',
        stop_price_scaled: 439_883,
        target_price_scaled: 438_470,
      }
      expect(CardSchema.safeParse(short).success).toBe(true)
    })

    it('accepts a TRADE with no position at all, which is what a back-filled one is', () => {
      expect(CardSchema.safeParse({ ...validRow, kind: 'TRADE' }).success).toBe(true)
    })

    /**
     * The row shape allows the link. *Which* card it may point at — a plan, in the same account — is
     * a question about another row, which neither this schema nor a CHECK can see: `link.ts`.
     */
    it('accepts a TRADE naming the plan it was recorded from', () => {
      const parsed = CardSchema.parse({ ...position, from_plan_card_id: validRow.account_id })
      expect(parsed.from_plan_card_id).toBe(validRow.account_id)
    })

    it.each([
      { why: 'an ANALYSIS carries no symbol', row: { ...validRow, symbol: 'XAUUSD' } },
      { why: 'a NOTE carries no entry price', row: { ...validRow, kind: 'NOTE', timeframe: null, entry_price_scaled: 1 } },
      // Was "no kind carries plan_source yet" until day 18's fill declared it on PLAN — the same
      // correction `from_plan_card_id` needed in 11c′, two lines down. `position` is a TRADE, and the
      // rule that remains is the DDL CHECK's: only a plan records where its numbers came from.
      { why: 'a TRADE carries no plan_source', row: { ...position, plan_source: 'PENDING_ORDER' } },
      // Was "no kind carries from_plan_card_id yet" until 11c′ declared it on TRADE. The rule that
      // remains is the DDL CHECK's: only a trade names the plan it was recorded from.
      { why: 'an ANALYSIS names no plan', row: { ...validRow, from_plan_card_id: validRow.id } },
      { why: 'a link is a card id', row: { ...position, from_plan_card_id: 'plan-1' } },
      { why: 'a price is never zero', row: { ...position, entry_price_scaled: 0 } },
      { why: 'a volume is never zero', row: { ...position, volume_lots_hundredths: 0 } },
      { why: 'a scaled price is an integer', row: { ...position, stop_price_scaled: 438_941.5 } },
      { why: 'direction is one of two', row: { ...position, direction: 'FLAT' } },
      { why: 'a price has no scale without its symbol', row: { ...position, symbol: null } },
      {
        why: 'a volume has no lot step without its symbol',
        row: {
          ...position,
          symbol: null,
          entry_price_scaled: null,
          stop_price_scaled: null,
          target_price_scaled: null,
          direction: null,
        },
      },
      { why: 'a LONG stop is below the entry', row: { ...position, stop_price_scaled: 439_500 } },
      { why: 'a LONG stop is not AT the entry', row: { ...position, stop_price_scaled: 439_412 } },
      {
        why: 'a SHORT stop is above the entry',
        row: { ...position, direction: 'SHORT', target_price_scaled: 438_000 },
      },
    ])('rejects a row where $why', ({ row }) => {
      expect(CardSchema.safeParse(row).success).toBe(false)
    })

    it('says which way round the stop should have been', () => {
      const parsed = CardSchema.safeParse({ ...position, stop_price_scaled: 439_500 })
      expect(parsed.success).toBe(false)
      expect(parsed.error?.issues[0]?.message).toBe('a LONG stop must be below the entry')
    })

    /** Half a position is not refused for being half typed in — that is a form, not a defect. */
    it('says nothing about the stop side while the direction is still unset', () => {
      const half = { ...position, direction: null, stop_price_scaled: 439_500 }
      expect(CardSchema.safeParse(half).success).toBe(true)
    })

    /**
     * A symbol on its own is fine — that is the first thing the form fills in, and refusing it
     * would mean the card could never be half-written.
     */
    it('accepts a symbol with no prices behind it yet', () => {
      const justTheSymbol = {
        ...position,
        direction: null,
        entry_price_scaled: null,
        stop_price_scaled: null,
        target_price_scaled: null,
        volume_lots_hundredths: null,
      }
      expect(CardSchema.safeParse(justTheSymbol).success).toBe(true)
    })

    it('says which way round that is, too', () => {
      const parsed = CardSchema.safeParse({ ...position, symbol: null })
      expect(parsed.success).toBe(false)
      expect(parsed.error?.issues[0]?.message).toBe(
        'a price or volume needs the symbol that gives it a scale',
      )
    })
  })
})
