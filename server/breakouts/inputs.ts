import { z } from 'zod'

import { DirectionSchema, ScaledPriceSchema, SymbolSchema } from '../../shared/schemas/primitives.ts'
import type { Db } from '../db/connection.ts'
import { firstValuesOf } from '../repository/day-plans.ts'

/**
 * **What a breakout snapshot is computed from: his figures as first saved** (BRK-1, D-869) — its revision 0, so an edit
 * made before the pass looks (or while MetaTrader is off) changes nothing it freezes. Null when there is no revision 0
 * to read, or only one a restore supplied: then nothing may be said of it as first saved (D-866's rule). The broker's
 * facts — a #trade's entry stamp and the plan its deal filled — are MetaTrader's, never his edit, and are read off the
 * card as the sync wrote them (`pass.ts`).
 *
 * Each value is read as the column it was; one of another shape is a column not given — never coerced into one.
 */
export interface FirstInputs {
  readonly symbol: string | null
  readonly direction: z.infer<typeof DirectionSchema> | null
  readonly entry_scaled: number | null
  readonly stop_scaled: number | null
}

const asOr = <T>(schema: z.ZodType<T>, value: unknown): T | null => {
  const parsed = schema.safeParse(value)
  return parsed.success ? parsed.data : null
}

export function firstInputsOf(db: Db, cardId: string): FirstInputs | null {
  const first = firstValuesOf(db, cardId)
  if (first === null) return null
  const value = (field: string): unknown => first.values.get(field) ?? null
  return {
    symbol: asOr(SymbolSchema, value('symbol')),
    direction: asOr(DirectionSchema, value('direction')),
    entry_scaled: asOr(ScaledPriceSchema, value('entry_price_scaled')),
    stop_scaled: asOr(ScaledPriceSchema, value('stop_price_scaled')),
  }
}
