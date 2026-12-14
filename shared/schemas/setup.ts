import { z } from 'zod'

import { IsoInstantSchema, RrMinHundredthsSchema } from './primitives.ts'

/**
 * **A setup, as he defines it on the Settings page** — migration 0029, session SET-1 (D-505 …). One row is one
 * **version** of a setup: its name, its version, his note on it, whether it fixes its own exits, and its entry
 * checklist in order. This reverses D-450's "a code registry, no table and no settings screen" for setups (owner's
 * ruling, 2026-10-12); the two entries that registry held are now rows with the same ids.
 *
 * Each rule below is one the table holds too, under the name given — the two must take exactly the same rows, because
 * a restore inserts what this schema passed (D-087).
 */

/** "No setup (discretionary)": a decision he made, as against a card he has not tagged yet, which holds null. Built in. */
export const NO_SETUP_ID = 'NONE'

/**
 * **«Main» — the built-in play's name** (HOUG-1 item 8, the owner's ruling of 2026-11-19, D-1026): the route he walks by
 * trial and error, measured as a play of its own — never read as "no setup". A constant, never stored: the row stays
 * nameless (0029's `only_no_setup_is_unnamed`), so `setups` is not rebuilt. Latin in both languages, as every play's name.
 */
export const MAIN_PLAY_NAME = 'Main'

/** Whether a name is «Main» whatever its capitals — the name a new setup may not take (HOUG-1, D-1026). */
export const isMainName = (name: string): boolean => name.replace(/[A-Z]/g, (letter) => letter.toLowerCase()) === 'main'

/** `setup_row_id_is_an_id`: the registry's two (`SP2L@1.0`, `NONE`) and the app's own UUIDs — never renamed or reused. */
export const SetupIdSchema = z.string().refine((id) => Array.from(id).length >= 1 && Array.from(id).length <= 40, 'expected 1 to 40 characters')

export const SETUP_NAME_MAX = 24
export const SETUP_VERSION_MAX = 12
export const SETUP_DESCRIPTION_MAX = 280
export const CHECKLIST_WORDING_MAX = 120
/** `checklist_position_is_a_place` allows 0 … 98. */
export const CHECKLIST_ITEMS_MAX = 99

/**
 * A short line of his own words, counted as SQLite's `length()` counts — in characters, stopping at a NUL, which is
 * therefore refused — and with no space at either end (0025's rule for an AI's name, D-466 N1, reused).
 */
export function shortText(max: number): z.ZodType<string> {
  return z.string().refine(
    (text) => {
      const characters = Array.from(text).length
      return characters >= 1 && characters <= max && !text.startsWith(' ') && !text.endsWith(' ') && !text.includes('\u0000')
    },
    `expected 1 to ${String(max)} characters, with no space at either end`,
  )
}

export const SetupNameSchema = shortText(SETUP_NAME_MAX)
export const SetupVersionSchema = shortText(SETUP_VERSION_MAX)
/** `setup_description_is_short`. Empty is legal: a description is optional. */
export const SetupDescriptionSchema = z.string().refine(
  (text) => Array.from(text).length <= SETUP_DESCRIPTION_MAX && !text.includes('\u0000'),
  `expected at most ${String(SETUP_DESCRIPTION_MAX)} characters`,
)

/**
 * **The day a play is played on** (PLAY-1A, 0070 `day_context_is_known`, D-991): his mark on a setup, so a plan made from
 * a prep level on a TREND day opens with the setup marked TREND (PLAY-1), on a RANGE day the one marked RANGE (PLAY-2) —
 * his playbook's two contexts (MARKET_PREP step 1). The words are the playbook's, not the prep run's UP / DOWN / RANGE.
 */
export const DayContextMarkSchema = z.enum(['TREND', 'RANGE'])
export type DayContextMark = z.infer<typeof DayContextMarkSchema>

/** `checklist_item_id_is_a_key` — the key a card's `checklist_answers` holds for the item. */
export const ChecklistItemIdSchema = z.string().regex(/^[0-9a-z]{1,8}$/)
/** `checklist_wording_is_a_line`: one line, his words. */
export const ChecklistWordingSchema = shortText(CHECKLIST_WORDING_MAX).refine((text) => !text.includes('\n'), 'one line')

export const ChecklistItemSchema = z.strictObject({ item_id: ChecklistItemIdSchema, wording: ChecklistWordingSchema })
export type ChecklistItem = z.infer<typeof ChecklistItemSchema>

/** 0 or 1, as the column holds it (the journal's other yes/no columns are read the same way). */
export const FlagSchema = z.union([z.literal(0), z.literal(1)])

const SetupShape = z.strictObject({
  id: SetupIdSchema,
  /** Null on the one row that is not a setup; its words are the app's. */
  name: SetupNameSchema.nullable(),
  version: SetupVersionSchema.nullable(),
  description: SetupDescriptionSchema,
  /** **The setup fixes its own exits**, so a first leg under the account's minimum R:R is information, never a warning (D-454). */
  own_exit_plan: FlagSchema,
  /**
   * **The version's own least R:R**, hundredths (CTX-1, 0033, D-560): shown beside the computed R:R in place of the
   * account's, never a block. Null: it names none, and the account's is shown. Defaults to null for a backup from
   * before 0033, which restores as that migration would have left it.
   */
  rr_min_hundredths: RrMinHundredthsSchema.nullable().default(null),
  /**
   * **Which day's prep context this version is pre-filled on** (PLAY-1A, 0070, D-991). Null: no mark. Defaults to null for
   * a backup from before 0070, which restores as that migration would have left it.
   */
  day_context: DayContextMarkSchema.nullable().default(null),
  /** Null while he trades it. Retired, it leaves every picker and stays readable on the cards that name it. */
  retired_at: IsoInstantSchema.nullable(),
  created_at: IsoInstantSchema,
  updated_at: IsoInstantSchema,
  /** The entry checklist, in order — the row's `setup_checklist_items`, their `position` being their place here. */
  checklist: z.array(ChecklistItemSchema).max(CHECKLIST_ITEMS_MAX),
})

export const SetupSchema = SetupShape.superRefine((setup, ctx) => {
  // `only_no_setup_is_unnamed`, `name_and_version_go_together`, `no_setup_is_never_retired` (0029).
  if ((setup.id === NO_SETUP_ID) !== (setup.name === null)) ctx.addIssue({ code: 'custom', path: ['name'], message: 'every setup but "no setup" has a name, and "no setup" has none' })
  if ((setup.name === null) !== (setup.version === null)) ctx.addIssue({ code: 'custom', path: ['version'], message: 'a name and a version are set together, or neither' })
  if (setup.id === NO_SETUP_ID && (setup.retired_at !== null || setup.own_exit_plan !== 0 || setup.checklist.length > 0)) {
    ctx.addIssue({ code: 'custom', path: ['id'], message: '"no setup" is never retired, has no exit plan and no checklist' })
  }
  // `no_setup_has_no_day_context` (0070): "no setup" is no play, so no day pre-fills it.
  if (setup.name === null && setup.day_context !== null) ctx.addIssue({ code: 'custom', path: ['day_context'], message: '"no setup" carries no day mark' })
  const seen = new Set<string>()
  setup.checklist.forEach((item, index) => {
    if (seen.has(item.item_id)) ctx.addIssue({ code: 'custom', path: ['checklist', index, 'item_id'], message: 'an item id is used once in a checklist' })
    seen.add(item.item_id)
  })
})
export type Setup = z.infer<typeof SetupSchema>

/**
 * **What the Settings page sends for a setup** — never an id, a stamp or `retired_at`: those are the server's. An
 * item he has just added has no `item_id` yet; the server gives it the next free one (`shared/setups/edit.ts`).
 */
export const SetupInputSchema = z.strictObject({
  /**
   * Not `none`, whatever its capitals (PLAY-1A, data-integrity-reviewer m2): the export's spelling of the built-in until
   * HOUG-1. Refused on input only — a row of it put back by a restore is read as it is. A NEW setup named `Main` is
   * refused where it is written (`server/repository/setups.ts`, HOUG-1): one he named so before keeps saving.
   */
  name: SetupNameSchema.refine((name) => name.replace(/[A-Z]/g, (letter) => letter.toLowerCase()) !== 'none', '"none" is the spelling of "no setup"'),
  version: SetupVersionSchema,
  description: SetupDescriptionSchema,
  own_exit_plan: FlagSchema,
  rr_min_hundredths: RrMinHundredthsSchema.nullable(),
  /**
   * His «روز روند / روز رنج» mark (PLAY-1A, D-991) — always sent: a page from before 0070 sends none, and is refused rather
   * than read as clearing a mark it never showed (data-integrity-reviewer n6). A backup's row defaults (`SetupSchema`).
   */
  day_context: DayContextMarkSchema.nullable(),
  checklist: z.array(z.strictObject({ item_id: ChecklistItemIdSchema.optional(), wording: ChecklistWordingSchema })).max(CHECKLIST_ITEMS_MAX),
})
export type SetupInput = z.infer<typeof SetupInputSchema>

/**
 * A setup as the list read answers it: the row, and how many cards — deleted ones too — name it. `moved_off`, only when true:
 * a bulk change of plays took cards off it, and its undo would put them back on it (SETUP-BULK-1, D-1189).
 */
export type SetupInUse = Setup & { readonly cards: number; readonly moved_off?: true }
