import { z } from 'zod'

import type { CardKindDefinition } from './types.ts'

/** Anything else worth keeping about the day. No chart, no money. */
export const NotePayloadSchema = z.strictObject({
  body: z.string(),
})

export const noteKind = {
  id: 'NOTE',
  hashtag: '#note',
  label: 'Note',
  accent: 'kind-note',
  schema: NotePayloadSchema,
  hasImages: true,
  entry: 'form',
  balanceTerms: [],
  pnlTerms: [],
  linkedFrom: null,
  settles: null,
  /** The catch-all. Nothing in MetaTrader is this card. */
  filledFromTerminal: [],
} as const satisfies CardKindDefinition

export type NotePayload = z.infer<typeof NotePayloadSchema>
