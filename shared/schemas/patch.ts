import { z } from 'zod'

/**
 * **An update schema: every field optional, and no defaults** (D-139).
 *
 * Zod 4 applies a field's `.default()` even inside `.partial()`, so `RowSchema.partial()` fills every
 * defaulted key the patch did not name — and a repository that merges the parsed patch over the stored
 * row then writes those defaults. Row schemas carry `.default(null)` on purpose, so that an older backup
 * missing a later column still parses (D-086); an update schema must not inherit them.
 *
 * Found on accounts first (currency reset to USD), then on cards by `data-integrity-reviewer`, 11e: a
 * `PATCH { day }` would have nulled a plan's whole position.
 */

type WithoutDefaults<Shape extends z.ZodRawShape> = {
  [Key in keyof Shape]: Shape[Key] extends z.ZodDefault<infer Inner> ? Inner : Shape[Key]
}

export function patchOf<Shape extends z.ZodRawShape>(schema: z.ZodObject<Shape>) {
  const stripped = Object.fromEntries(
    Object.entries(schema.shape).map(([key, field]) => [key, field instanceof z.ZodDefault ? field.unwrap() : field]),
  )
  // `Object.fromEntries` forgets which key held which schema; the mapped type restores exactly that.
  return z.strictObject(stripped as WithoutDefaults<Shape>).partial()
}
