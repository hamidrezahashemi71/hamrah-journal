import type { ZodObject } from 'zod'

/**
 * The card kinds, in display order. This list is the single place the ids are written down:
 * `CardKindId`, the registry's completeness check and the Zod enum are all derived from it,
 * so they cannot drift apart.
 *
 * Adding a fifth kind starts here — see the recipe in ARCHITECTURE.md §3.
 */
export const CARD_KIND_IDS = ['ANALYSIS', 'TRADE', 'RESULT', 'NOTE'] as const

export type CardKindId = (typeof CARD_KIND_IDS)[number]

/**
 * Everything the app is allowed to know about a card kind. ARCHITECTURE.md §3.
 *
 * The rest of the codebase reads these fields; it never branches on the id. That is why
 * `switch (kind)` is a lint error outside this folder: each new branch elsewhere is a place
 * that has to be found again when a fifth kind arrives.
 *
 * §3 sketched the schema slot as `ZodTypeAny`. It is `ZodObject` here: every payload is a
 * set of named fields, and having the shape available is what lets the `cards` row schema
 * read the kind-conditional rules off the registry instead of restating them (see
 * shared/schemas/card.ts and ARCHITECTURE.md D-015).
 */
export interface CardKindDefinition<S extends ZodObject = ZodObject> {
  readonly id: CardKindId
  /** Fixed, rendered, never typed by the user and never stored (SPEC.md §3). */
  readonly hashtag: `#${string}`
  readonly label: string
  /** A design-token *name*, never a colour value — day 4 owns what it resolves to. */
  readonly accent: string
  /** The Zod schema for this kind's payload: the fields beyond the common card columns. */
  readonly schema: S
  readonly hasImages: boolean
  /** Only RESULT, today. The balance is derived from exactly these cards. */
  readonly affectsBalance: boolean
}
