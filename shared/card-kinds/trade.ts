import { z } from 'zod'

import { TimeframeSchema } from '../schemas/primitives.ts'
import type { CardKindDefinition } from './types.ts'

/** The entry itself. What was taken and why — never what it earned; that is a RESULT. */
export const TradePayloadSchema = z.strictObject({
  body: z.string(),
  timeframe: TimeframeSchema.nullable(),
})

export const tradeKind = {
  id: 'TRADE',
  hashtag: '#trade',
  label: 'Trade',
  accent: 'kind-trade',
  schema: TradePayloadSchema,
  hasImages: true,
  affectsBalance: false,
} as const satisfies CardKindDefinition

export type TradePayload = z.infer<typeof TradePayloadSchema>
