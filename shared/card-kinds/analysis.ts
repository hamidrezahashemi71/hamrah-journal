import { z } from 'zod'

import { TimeframeSchema } from '../schemas/primitives.ts'
import type { CardKindDefinition } from './types.ts'

/** Chart reading: what the market is doing, usually with screenshots. */
export const AnalysisPayloadSchema = z.strictObject({
  body: z.string(),
  timeframe: TimeframeSchema.nullable(),
})

export const analysisKind = {
  id: 'ANALYSIS',
  hashtag: '#analysis',
  label: 'Analysis',
  accent: 'kind-analysis',
  schema: AnalysisPayloadSchema,
  hasImages: true,
  entry: 'form',
  balanceTerms: [],
  pnlTerms: [],
  linkedFrom: null,
  settles: null,
  /** A chart read is nobody's order. Nothing in MetaTrader is this card. */
  filledFromTerminal: [],
} as const satisfies CardKindDefinition

export type AnalysisPayload = z.infer<typeof AnalysisPayloadSchema>
