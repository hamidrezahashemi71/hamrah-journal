import { z } from 'zod'

import { AUTHORSHIP_PAYLOAD } from '../schemas/card-authorship.ts'
import type { CardKindDefinition } from './types.ts'

/** Anything else worth keeping about the day. No chart, no money — and, since 0025, who wrote it and where a pasted one came from. */
export const NotePayloadSchema = z.strictObject({
  body: z.string(),
  ...AUTHORSHIP_PAYLOAD,
})

export const noteKind = {
  id: 'NOTE',
  hashtag: '#note',
  refLetter: 'N',
  label: 'Note',
  bodyLabel: 'note',
  accent: 'kind-note',
  schema: NotePayloadSchema,
  hasImages: true,
  entry: 'form',
  writing: 'editor',
  copy: 'whole',
  priceAlert: 'none',
  reminder: 'offered',
  lesson: 'offered',
  madeUnder: 'offered',
  duplicate: 'none',
  whilePaused: 'written',
  moves: 'in-day',
  scenario: 'none',
  breakout: 'none',
  balanceTerms: [],
  pnlTerms: [],
  linkedFrom: null,
  settles: null,
  drawnFrom: null,
  liveOf: null,
  annotated: 'none',
  contextAsk: 'none',
  /** The catch-all. Nothing in MetaTrader is this card. */
  filledFromTerminal: [],
} as const satisfies CardKindDefinition

export type NotePayload = z.infer<typeof NotePayloadSchema>
