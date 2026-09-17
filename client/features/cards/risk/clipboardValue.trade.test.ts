import { describe, expect, it } from 'vitest'

import type { CardKindId } from '../../../../shared/card-kinds/types.ts'
import { parseDecimalToScaled } from '../../../../shared/price.ts'
import { CardSchema, type Card } from '../../../../shared/schemas/card.ts'
import { clipboardValueOf, COPY_FIELDS, type CopyField } from './clipboardValue.ts'

/**
 * **A trade copies exactly as a plan does** (14e, D-217) — the reversal of 14b's plan-only icons.
 *
 * `clipboardValue.test.ts` holds the function over every scale with a bare four-column source. This holds it over
 * **whole rows of both kinds**, parsed through `CardSchema`, so the claim "the columns are identical by construction"
 * is checked on the rows the Views are actually handed rather than assumed: the same position written as a plan and
 * as a trade copies the same four strings, and each reads back as its own row's value. Two instruments — gold's two
 * decimals and a five-decimal pair — because those are the two ways a scale goes wrong.
 */

const COLUMN = {
  volume: 'volume_lots_hundredths',
  entry: 'entry_price_scaled',
  stop: 'stop_price_scaled',
  target: 'target_price_scaled',
} as const satisfies Record<CopyField, keyof Card>

const POSITIONS = [
  { symbol: 'XAUUSD', price_scale: 100, entry: 335_842, stop: 335_210, target: 337_130, lots: 150, expected: ['1.50', '3358.42', '3352.10', '3371.30'] },
  { symbol: 'EURUSD', price_scale: 100_000, entry: 116_752, stop: 116_500, target: 117_000, lots: 4, expected: ['0.04', '1.16752', '1.16500', '1.17000'] },
] as const

const KINDS: CardKindId[] = ['PLAN', 'TRADE']
const ID_OF: Partial<Record<CardKindId, string>> = {
  PLAN: '11111111-1111-4111-8111-111111111111',
  TRADE: '22222222-2222-4222-8222-222222222222',
}

function rowOf(kind: CardKindId, position: (typeof POSITIONS)[number]): Card {
  return CardSchema.parse({
    id: ID_OF[kind],
    account_id: '33333333-3333-4333-8333-333333333333',
    day: '2026-09-17',
    kind,
    occurred_at: '2026-09-17T10:00:00+03:30',
    timeframe: null,
    body: '',
    profit_minor: null,
    loss_minor: null,
    symbol: position.symbol,
    direction: 'LONG',
    entry_price_scaled: position.entry,
    stop_price_scaled: position.stop,
    target_price_scaled: position.target,
    volume_lots_hundredths: position.lots,
    risk_input_mode: 'PERCENT',
    risk_pct_bp: 100,
    sort_index: 0,
    created_at: '2026-09-17T10:00:00+03:30',
    updated_at: '2026-09-17T10:00:00+03:30',
  })
}

describe('copying a position from either kind', () => {
  for (const position of POSITIONS) {
    for (const kind of KINDS) {
      it(`${kind} in ${position.symbol}: each copied figure reads back as the row`, () => {
        const row = rowOf(kind, position)
        const instrument = { price_scale: position.price_scale }

        expect(COPY_FIELDS.map((field) => clipboardValueOf(field, row, instrument))).toEqual(position.expected)
        for (const field of COPY_FIELDS) {
          const scale = field === 'volume' ? 100 : position.price_scale
          const copied = clipboardValueOf(field, row, instrument) ?? ''
          expect(parseDecimalToScaled(copied, scale, field), `${kind} ${field}`).toBe(row[COLUMN[field]])
        }
      })
    }

    it(`${position.symbol}: the plan and the trade copy the same four strings`, () => {
      const [plan, trade] = KINDS.map((kind) => rowOf(kind, position))
      const instrument = { price_scale: position.price_scale }
      const copies = (row: Card | undefined): (string | null)[] =>
        COPY_FIELDS.map((field) => (row === undefined ? null : clipboardValueOf(field, row, instrument)))
      expect(copies(trade)).toEqual(copies(plan))
    })
  }
})
