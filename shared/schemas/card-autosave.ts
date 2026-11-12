import { z } from 'zod'

import { BlocksSchema } from '../text-blocks/blocks.ts'
import { MarksSchema } from '../text-marks/marks.ts'

/** A card's text as the editor holds it: the words, his marks on them, and what each paragraph is (NOTE-1A). */
export const CardTextSchema = z.strictObject({
  body: z.string(),
  body_marks: MarksSchema.nullable(),
  body_blocks: BlocksSchema.nullable(),
})
export type CardTextInput = z.infer<typeof CardTextSchema>

/**
 * **`PUT /api/cards/:id/autosave`** (NOTE-1A, D-966): the text to write, and `expected` — the text the editor last read
 * or wrote. The card holding another is answered 409 `{ refused: 'CHANGED' }` and nothing is written.
 */
export const AutosaveInputSchema = CardTextSchema.extend({ expected: CardTextSchema })
export type AutosaveInput = z.infer<typeof AutosaveInputSchema>
