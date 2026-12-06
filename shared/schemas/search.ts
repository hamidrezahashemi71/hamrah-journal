import { z } from 'zod'

import { CardRefSchema } from '../card-ref/ref.ts'
import { CardKindIdSchema } from '../card-kinds/index.ts'
import { IsoInstantSchema, LocalDaySchema } from './primitives.ts'

/**
 * **One search for the whole journal — the read's shapes** (SEARCH-1 commit 2; D-1175). Every object is strict and every
 * row is built from an explicit projection, never a spread card (D13, data-integrity-reviewer m6): a field the answer does
 * not declare — a `_minor` figure above all — fails the tests' strict parse (the route does not parse what it sends).
 */

/** The longest query read (D5). */
export const SEARCH_QUERY_LONGEST = 200

/**
 * Each group's first, at most (D5) — newest first for cards, reviews and lessons; tasks in the box's order, plays by name.
 * Its `total` says how many matched.
 */
export const SEARCH_GROUP_MOST = 30

/**
 * `q` — what he typed, trimmed; `day` — the played day, which the page sends only under the SIM date veil: then only that
 * day's cards and reviews are read, so the totals are the played day's too (D6). The route takes it in any journal; his
 * page never sends it.
 */
export const SearchQuerySchema = z.strictObject({
  q: z.string().trim().min(1).max(SEARCH_QUERY_LONGEST),
  day: LocalDaySchema.optional(),
})
export type SearchQuery = z.infer<typeof SearchQuerySchema>

/** Where an item comes from — the groups after the card kinds, in this order (D4). */
export const SEARCH_SOURCES = ['card', 'lesson', 'review', 'wait', 'play'] as const
export const SearchSourceSchema = z.enum(SEARCH_SOURCES)
export type SearchSource = z.infer<typeof SearchSourceSchema>

/** A lesson's status, or a retired play's `RETIRED` — the page words every one but `ACTIVE`. Null for everything else. */
export const SearchItemStateSchema = z.enum(['ACTIVE', 'DRAFT', 'ARCHIVED', 'RETIRED'])

/** A matched run of the snippet, `[start, end)` in UTF-16 units of `text`. */
export const SearchMarkSchema = z.strictObject({ start: z.int().nonnegative(), end: z.int().positive() })
export type SearchMark = z.infer<typeof SearchMarkSchema>

export const SearchItemSchema = z.strictObject({
  /** A card's, a lesson's, a review's or a task's id — or a play's, which is its own name for its row (1–40 characters). */
  id: z.string().min(1).max(40),
  day: LocalDaySchema.nullable(),
  at: IsoInstantSchema.nullable(),
  ref: CardRefSchema.nullable(),
  symbol: z.string().nullable(),
  /** The snippet (D12): at most 160 units of the item's own text around its first match. */
  text: z.string(),
  marks: z.array(SearchMarkSchema),
  /** Its tags' names — a card's, a lesson's. */
  tags: z.array(z.string()),
  /** The card whose own ref he typed: first in its group (D3). */
  exact: z.boolean(),
  state: SearchItemStateSchema.nullable(),
})
export type SearchItem = z.infer<typeof SearchItemSchema>

export const SearchGroupSchema = z.strictObject({
  of: SearchSourceSchema,
  /** The card kind of a card group; null for every other source. */
  kind: CardKindIdSchema.nullable(),
  total: z.int().nonnegative(),
  items: z.array(SearchItemSchema).max(SEARCH_GROUP_MOST),
})
export type SearchGroup = z.infer<typeof SearchGroupSchema>

/** The answer echoes `q`, so the page drops an answer to a query it no longer shows (D9). An empty group is not sent. */
export const SearchAnswerSchema = z.strictObject({
  q: z.string(),
  groups: z.array(SearchGroupSchema),
})
export type SearchAnswer = z.infer<typeof SearchAnswerSchema>
