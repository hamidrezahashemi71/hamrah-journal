import { z } from 'zod'

import { IdSchema, IsoInstantSchema } from './primitives.ts'
import { FlagSchema, shortText } from './setup.ts'

/**
 * **An AI a card may name as its writer** — migration 0029, session SET-1 (D-506). Until now the name was typed on
 * each card (`author_label`, 0025); it is now a row, named once, and a card holds its id. So renaming a source renames
 * it on every card, and the statistics that come next group by the id, never by text.
 *
 * The app calls no AI: a source is a name he keeps a list of (SPEC.md §2).
 */
export const AI_SOURCE_NAME_MAX = 24

/** `ai_source_name_is_short` (0029) — 0025's rule for a label, word for word: 1 to 24 characters, no edge space, no NUL. */
export const AiSourceNameSchema = shortText(AI_SOURCE_NAME_MAX)

export const AiSourceSchema = z.strictObject({
  id: IdSchema,
  name: AiSourceNameSchema,
  /** Hidden: it leaves the select and stays on the cards that name it. A source in use is hidden, never deleted. */
  hidden: FlagSchema,
  created_at: IsoInstantSchema,
  updated_at: IsoInstantSchema,
})
export type AiSource = z.infer<typeof AiSourceSchema>

/** A source as the list read answers it: the row, and how many cards — deleted ones too — name it. */
export type AiSourceInUse = AiSource & { readonly cards: number }

export const AiSourceCreateSchema = z.strictObject({ name: AiSourceNameSchema })
export const AiSourcePatchSchema = z.strictObject({ name: AiSourceNameSchema.optional(), hidden: FlagSchema.optional() })

/**
 * **A name as the table compares it**: SQLite's `NOCASE` folds the 26 ASCII letters and nothing else, so this does
 * exactly that — `claude` and `Claude` are one source, and two names that differ in any other way are two. Using
 * `toLowerCase()` here would call two names equal that the table's UNIQUE takes as different (D-466 N1's rule: the
 * schema and the table agree in both directions).
 */
export function foldSourceName(name: string): string {
  return name.replace(/[A-Z]/g, (letter) => letter.toLowerCase())
}

/** The source of a list that a name names, without regard to case — or undefined. */
export function sourceNamed<Source extends Pick<AiSource, 'name'>>(sources: readonly Source[], name: string): Source | undefined {
  const folded = foldSourceName(name)
  return sources.find((source) => foldSourceName(source.name) === folded)
}
