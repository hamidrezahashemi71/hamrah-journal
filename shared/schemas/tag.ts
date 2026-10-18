import { z } from 'zod'

import { IdSchema, IsoInstantSchema } from './primitives.ts'
import { shortText } from './setup.ts'

/**
 * **His own tags** — migration 0036, FIELD-1D (D-593). A second, free axis beside the four hashtags: what a card is
 * ABOUT, in his words. Per account; never deleted — archived, it leaves the pickers and stays on the cards that carry
 * it, and can be restored. Separate from setups: «tagged trades» for the statistics still means a setup.
 */
export const TAG_NAME_MAX = 20

/** The eight chip colours of the design palette (D-596) — `tag_colour_is_a_chip_colour`, in the order Settings offers them. */
export const TAG_COLOURS = ['jade', 'clay', 'olive', 'gold', 'blue', 'teal', 'violet', 'slate'] as const
export const TagColourSchema = z.enum(TAG_COLOURS)
export type TagColour = z.infer<typeof TagColourSchema>

/**
 * `tag_name_is_short_and_trimmed` (0036): 1 to 20 characters, no edge space, no NUL — the rule of every short name here —
 * and **one line**, no break and no tab (data-integrity-reviewer): day.md writes a tag into a card's heading.
 */
export const TagNameSchema = shortText(TAG_NAME_MAX).refine((text) => !/[\r\n\t]/.test(text), 'one line')

/** `tag_emoji_is_short` (0036): a few characters at most. What it is, is the form's to offer (scope-warden's cut). */
export const TagEmojiSchema = shortText(8)

export const TagSchema = z.strictObject({
  id: IdSchema,
  account_id: IdSchema,
  name: TagNameSchema,
  colour: TagColourSchema,
  emoji: TagEmojiSchema.nullable(),
  archived_at: IsoInstantSchema.nullable(),
  sort_order: z.int().nonnegative(),
  created_at: IsoInstantSchema,
})
export type Tag = z.infer<typeof TagSchema>

export const TagCreateSchema = z.strictObject({ name: TagNameSchema, colour: TagColourSchema, emoji: TagEmojiSchema.nullable() })
export type TagCreate = z.infer<typeof TagCreateSchema>

/** Rename, recolour, change or clear the emoji, archive (true) or restore (false). Each optional; none is a no-op. */
export const TagPatchSchema = z.strictObject({
  name: TagNameSchema.optional(),
  colour: TagColourSchema.optional(),
  emoji: TagEmojiSchema.nullable().optional(),
  archived: z.boolean().optional(),
})
export type TagPatch = z.infer<typeof TagPatchSchema>

/** A card's whole set of tags, replaced in one request — the picker's tick or untick sends the set it now shows. */
export const CardTagsInputSchema = z.strictObject({ tag_ids: z.array(IdSchema).max(64) })
export const CardStarInputSchema = z.strictObject({ starred: z.boolean() })

/** One row of `card_tags` (0036), as a backup holds it. */
export const CardTagSchema = z.strictObject({ card_id: IdSchema, tag_id: IdSchema, added_at: IsoInstantSchema })
export type CardTag = z.infer<typeof CardTagSchema>

/**
 * **A name as the table compares it**: SQLite's `NOCASE` folds the 26 ASCII letters and nothing else, so this does
 * exactly that — `News` and `news` are one tag, and two names that differ in any other way are two (D-466 N1's rule:
 * the schema and the table agree in both directions; `foldSourceName`'s twin).
 */
export function foldTagName(name: string): string {
  return name.replace(/[A-Z]/g, (letter) => letter.toLowerCase())
}

/** The tag of a list that a name names, without regard to case — other than `except` — or undefined. */
export function tagNamed<Named extends Pick<Tag, 'id' | 'name'>>(tags: readonly Named[], name: string, except: string | null = null): Named | undefined {
  const folded = foldTagName(name)
  return tags.find((tag) => tag.id !== except && foldTagName(tag.name) === folded)
}

/** A tag as a chip or an export cell reads it: its emoji first when it has one — `📰 news`, `A+`. */
export function tagLabel(tag: Pick<Tag, 'name' | 'emoji'>): string {
  return tag.emoji === null ? tag.name : `${tag.emoji} ${tag.name}`
}
