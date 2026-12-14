import { z } from 'zod'

import { AUTHORSHIP_PAYLOAD } from '../schemas/card-authorship.ts'
import { SymbolSchema, TimeframeSchema } from '../schemas/primitives.ts'
import type { CardKindDefinition } from './types.ts'

/**
 * Chart reading: what the market is doing, usually with screenshots — and, since 0025, who read it (his own, or an
 * AI's) and where a pasted one was copied from (`card-authorship.ts`).
 */
export const AnalysisPayloadSchema = z.strictObject({
  body: z.string(),
  timeframe: TimeframeSchema.nullable(),
  ...AUTHORSHIP_PAYLOAD,
  /**
   * The symbol it reads, when the journal can know it (BRK-1, the owner's ruling, D-871): Claude's answer names it, or
   * the account's day holds one symbol only — and his to change. NULL counts as "the same" when a #plan looks for the
   * analysis it came from. Not `symbol`, the priced column of a #plan and #trade (0054 says why).
   */
  analysis_symbol: SymbolSchema.nullable().default(null),
})

export const analysisKind = {
  id: 'ANALYSIS',
  hashtag: '#analysis',
  refLetter: 'A',
  label: 'Analysis',
  bodyLabel: 'entry',
  accent: 'kind-analysis',
  schema: AnalysisPayloadSchema,
  hasImages: true,
  entry: 'form',
  writing: 'form',
  /** Words and screenshots, and nothing a second card must not hold: the same read goes into every account's journal. */
  copy: 'whole',
  priceAlert: 'offered',
  reminder: 'none',
  lesson: 'offered',
  /** His own scenario, written by «افزودن سناریو» into the body (UX-7 item 8, D-843). */
  madeUnder: 'offered',
  duplicate: 'none',
  whilePaused: 'written',
  moves: 'in-day',
  scenario: 'offered',
  breakout: 'none',
  balanceTerms: [],
  pnlTerms: [],
  linkedFrom: null,
  settles: null,
  drawnFrom: null,
  liveOf: null,
  annotated: 'none',
  contextAsk: 'none',
  /** A chart read is nobody's order. Nothing in MetaTrader is this card. */
  filledFromTerminal: [],
} as const satisfies CardKindDefinition

export type AnalysisPayload = z.infer<typeof AnalysisPayloadSchema>
