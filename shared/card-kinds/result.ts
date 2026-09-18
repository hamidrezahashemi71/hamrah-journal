import { z } from 'zod'

import { MinorAmountSchema } from '../schemas/primitives.ts'
import type { CardKindDefinition } from './types.ts'

/**
 * The only kind that moves the balance.
 *
 * Both money fields are magnitudes and both are non-negative: a loss is recorded in
 * `loss_minor`, never as a negative `profit_minor`. The sign lives in which column it is,
 * which is what makes the balance a plain sum of two columns (SPEC.md §4).
 */
export const ResultPayloadSchema = z.strictObject({
  body: z.string(),
  profit_minor: MinorAmountSchema.nonnegative(),
  loss_minor: MinorAmountSchema.nonnegative(),
})

export const resultKind = {
  id: 'RESULT',
  hashtag: '#result',
  label: 'Result',
  accent: 'kind-result',
  schema: ResultPayloadSchema,
  hasImages: true,
  affectsBalance: true,
  linkedFrom: null,
  settles: 'TRADE',
  /** Empty today, like `#trade`: a result is filled from the **closing deal**, in that same later session. */
  filledFromTerminal: [],
} as const satisfies CardKindDefinition

export type ResultPayload = z.infer<typeof ResultPayloadSchema>
