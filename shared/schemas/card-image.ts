import { z } from 'zod'

import { IdSchema, IsoInstantSchema } from './primitives.ts'

/**
 * A path relative to `data/media/`, shaped `YYYY/MM/<generated-name>` (ARCHITECTURE.md §5).
 *
 * The pattern is deliberately narrow: it admits no `..`, no leading slash and no drive
 * letter, so a stored path cannot describe a location outside the media root. The server
 * still resolves and re-checks every path before touching the disk — this is the first of
 * the two gates, not the only one.
 */
export const MediaPathSchema = z
  .string()
  .regex(
    /^\d{4}\/\d{2}\/[A-Za-z0-9][A-Za-z0-9._-]*$/,
    'expected a path relative to data/media/, e.g. 2026/09/<uuid>.png',
  )

/** The `card_images` row, field for field with SPEC.md §3. */
export const CardImageSchema = z.strictObject({
  id: IdSchema,
  card_id: IdSchema,
  file_path: MediaPathSchema,
  thumb_path: MediaPathSchema.nullable(),
  /** Metadata only. It never reaches a path — that is how a filename becomes a traversal. */
  original_name: z.string().nullable(),
  /** Images only; non-image attachments are out of scope (SPEC.md §2). */
  mime_type: z.string().regex(/^image\/[a-z0-9.+-]+$/, 'expected an image MIME type'),
  /** A zero-byte image is a failed write, never a valid row. */
  byte_size: z.int().positive(),
  width: z.int().positive().nullable(),
  height: z.int().positive().nullable(),
  sort_index: z.int().nonnegative(),
  created_at: IsoInstantSchema,
})

export type CardImage = z.infer<typeof CardImageSchema>
export type MediaPath = z.infer<typeof MediaPathSchema>
