import { z } from 'zod'

import { CardKindIdSchema } from '../card-kinds/index.ts'
import { CardRefSchema } from '../card-ref/ref.ts'
import { BatchIdSchema } from './card-revision.ts'
import { PLAY_TAG_MAX } from './play-tag.ts'
import { DirectionSchema, IdSchema, IsoInstantSchema, LocalDaySchema, SymbolSchema, UtcInstantSchema } from './primitives.ts'
import { SetupIdSchema } from './setup.ts'

/**
 * **The play of many cards changed in one action** (SETUP-BULK-1, D-1189; the owner's rulings of 2026-12-02 11:16) — what
 * «تغییر گروهی پلی» asks and is answered: a preview that names every card, the one write, and the undo of the LAST such change.
 * The rules are `shared/play-bulk/`'s; nothing here reaches MetaTrader.
 */

/** Card codes in one paste. The cards a change moves are bounded apart: at most `PLAY_TAG_MAX`. */
export const BULK_REFS_MAX = 200

export const PlayBulkPreviewInputSchema = z.strictObject({
  refs: z.array(CardRefSchema).max(BULK_REFS_MAX),
  /** Null until he has pressed a play: the codes are looked up, nothing is said to move. */
  setup_id: SetupIdSchema.nullable(),
})
export type PlayBulkPreviewInput = z.infer<typeof PlayBulkPreviewInputSchema>

/**
 * **What the preview he confirmed said**: the play it was asked of, every card it would write with the play that card names
 * itself, and every card whose play changes in effect — a later leg follows its leg 1 and is not written, and still makes the number on the button true.
 */
export const PlayBulkExpectSchema = z.strictObject({
  setup_id: SetupIdSchema.nullable(),
  written: z.array(z.strictObject({ card_id: IdSchema, setup_id: SetupIdSchema.nullable() })).max(PLAY_TAG_MAX),
  changing: z.array(IdSchema).max(PLAY_TAG_MAX),
})
export type PlayBulkExpect = z.infer<typeof PlayBulkExpectSchema>

export const PlayBulkInputSchema = z.strictObject({
  refs: z.array(CardRefSchema).min(1).max(BULK_REFS_MAX),
  setup_id: SetupIdSchema,
  expect: PlayBulkExpectSchema.refine((expect) => expect.written.length > 0, 'a bulk change writes at least one card'),
})
export type PlayBulkInput = z.infer<typeof PlayBulkInputSchema>

export const PlayBulkUndoInputSchema = z.strictObject({ batch_id: BatchIdSchema })

/** Why a card he did not paste is here: what brought it, and — for a leg — which leg, and whether it only follows leg 1. */
export const BulkWhySchema = z.discriminatedUnion('by', [
  z.strictObject({ by: z.literal('plan'), ref: CardRefSchema }),
  z.strictObject({ by: z.literal('trade'), ref: CardRefSchema }),
  z.strictObject({ by: z.literal('leg'), ref: CardRefSchema, leg: z.int().positive().nullable(), follows: z.boolean() }),
])
export type BulkWhy = z.infer<typeof BulkWhySchema>

/** Why a card does not change (the plan's §2.3) — a code and what its words need; the page says it (C3). */
export const BulkReasonSchema = z.discriminatedUnion('code', [
  z.strictObject({ code: z.literal('NOT_FOUND') }),
  z.strictObject({ code: z.literal('OTHER_ACCOUNT'), account: z.string() }),
  z.strictObject({ code: z.literal('NO_PLAY'), kind: CardKindIdSchema }),
  z.strictObject({ code: z.literal('BINNED') }),
  z.strictObject({ code: z.literal('BINNED_MEMBER'), ref: CardRefSchema }),
  z.strictObject({ code: z.literal('NO_TRADE') }),
  z.strictObject({ code: z.literal('OPEN') }),
  z.strictObject({ code: z.literal('ORDER') }),
  z.strictObject({ code: z.literal('CHECKLIST'), setup_id: SetupIdSchema.nullable() }),
  z.strictObject({ code: z.literal('TWIN') }),
  z.strictObject({ code: z.literal('GROUP'), ref: CardRefSchema }),
])
export type BulkReason = z.infer<typeof BulkReasonSchema>

/** One card as the preview draws it; `from` is the play it is read under now — its own, or its leg 1's. */
export const BulkRowSchema = z.strictObject({
  card_id: IdSchema,
  ref: CardRefSchema,
  kind: CardKindIdSchema,
  day: LocalDaySchema,
  occurred_at: IsoInstantSchema,
  symbol: SymbolSchema.nullable(),
  direction: DirectionSchema.nullable(),
  from: SetupIdSchema.nullable(),
  why: BulkWhySchema.nullable(),
})
export type BulkRow = z.infer<typeof BulkRowSchema>

/** A card that stays as it is, with its reason; `row` is null for a code that is no card of this account's plays. */
export const BulkUnchangedSchema = z.strictObject({ ref: CardRefSchema, reason: BulkReasonSchema, row: BulkRowSchema.nullable() })
export type BulkUnchanged = z.infer<typeof BulkUnchangedSchema>

/** What keeps the whole action from being done, whatever was pasted. */
export const BulkBlockedSchema = z.enum(['SIM', 'RETIRED', 'TOO_MANY'])
export type BulkBlocked = z.infer<typeof BulkBlockedSchema>

/** Why one card of the last change keeps the undo from being done (§2.5). */
export const UndoRefusalSchema = z.strictObject({ ref: CardRefSchema, why: z.enum(['CHANGED', 'BINNED', 'CHECKLIST']) })
export type UndoRefusal = z.infer<typeof UndoRefusalSchema>

/** **The account's last bulk change**: how many cards read its play by it, whether it was taken back, what would refuse that. */
export const LastBulkSchema = z.strictObject({
  batch_id: BatchIdSchema,
  at: UtcInstantSchema,
  setup_id: SetupIdSchema,
  cards: z.int().nonnegative(),
  undone: z.boolean(),
  refused: z.array(UndoRefusalSchema),
})
export type LastBulk = z.infer<typeof LastBulkSchema>

export const PlayBulkPreviewSchema = z.strictObject({
  /** The account's name, for the dialog to say whose cards these are. */
  account: z.string(),
  read: z.int().nonnegative(),
  found: z.int().nonnegative(),
  blocked: BulkBlockedSchema.nullable(),
  /** One list per group that moves together, a trade with its plan beneath it; what he did not paste and is not such a pair is in `pulled`. */
  changing: z.array(z.array(BulkRowSchema)),
  pulled: z.array(BulkRowSchema),
  unchanged: z.array(BulkUnchangedSchema),
  already: z.array(BulkRowSchema),
  counts: z.strictObject({ cards: z.int().nonnegative(), trades: z.int().nonnegative(), plans: z.int().nonnegative() }),
  /** What the confirm sends back, so a write after anything changed is refused (`STALE`). */
  expect: PlayBulkExpectSchema,
  /** Closed trades that would read «پلی پس از بستن» (D-1187's rule, asked of the cards as they would be). */
  after_close: z.int().nonnegative(),
  /** The target's version was made after this many of the cards: allowed — it is the whole case — and said. */
  older: z.strictObject({ made_at: IsoInstantSchema, cards: z.int().positive() }).nullable(),
  off_list: z.boolean(),
  last: LastBulkSchema.nullable(),
})
export type PlayBulkPreview = z.infer<typeof PlayBulkPreviewSchema>

export const PlayBulkDoneSchema = z.strictObject({ batch_id: BatchIdSchema, changed: z.int().positive(), written: z.int().positive() })
export type PlayBulkDone = z.infer<typeof PlayBulkDoneSchema>

/** `joined`: cards that came under a moved card since, and keep the new play — said, never changed. */
export const PlayBulkUndoneSchema = z.strictObject({ reverted: z.int().nonnegative(), joined: z.array(CardRefSchema) })
export type PlayBulkUndone = z.infer<typeof PlayBulkUndoneSchema>
