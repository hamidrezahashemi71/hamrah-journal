import { z } from 'zod'

import { CardKindIdSchema } from '../card-kinds/index.ts'
import { CardRefSchema } from '../card-ref/ref.ts'
import { IdSchema, IsoInstantSchema } from './primitives.ts'

/**
 * **What a refused third tack answers beside its sentence** (DAY-PIN-1, D-1117): the two cards at the day's places, in place
 * order. In a file of its own: it names a kind, and the kinds' registry reads the row's schema, which holds `day-tack.ts`.
 */

/** One of the two — enough to name it as the page's lists do («10:42 · پلن · P-NKA0D»). */
export const HeldCardSchema = z.object({ id: IdSchema, occurred_at: IsoInstantSchema, kind: CardKindIdSchema, ref: CardRefSchema.nullable() })
export type HeldCard = z.infer<typeof HeldCardSchema>

export const DayTackRefusalSchema = z.object({ held: z.array(HeldCardSchema).length(2) })
