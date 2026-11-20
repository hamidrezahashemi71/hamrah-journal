import { z } from 'zod'

import type { InvalidationKind } from './plan-rules.ts'
import { ScaledPriceSchema, type Direction } from './primitives.ts'

/**
 * **A #plan's structural cancel, its reason, and its own expiry time** (PLAN-CANCEL-1A, migration 0079, D-1043) — his
 * standing rule since 2026-11-20: every plan names the price at which, not yet filled, it is void, and why. Each rule
 * below is one the table holds too (D-087); the form's sentences for them are `shared/plan-cancel.ts`'s.
 *
 * - **`structural_cancel_price_scaled`** «لغو ساختاری» — the level, at the instrument's scale. Its side is read against
 *   the entry, never stored: below the entry a touch is at or below it, above at or above it — so a level needs an entry
 *   and is never the entry itself.
 * - **`structural_cancel_reason`** «چرا» — one line he writes, only beside a level.
 * - **`plan_expiry_broker_minute`** «ساعت انقضا» — a minute of the BROKER's clock, the send dialog's cancel-time clock
 *   (never his own, which «خروج تا» is): it prefills that field, and a plan never placed closes «منقضی شد» at it.
 *
 * All three are his: in the create and the patch, tracked by the card's history (FIELD-1E).
 */
export const PLAN_CANCEL_COLUMNS = ['structural_cancel_price_scaled', 'structural_cancel_reason', 'plan_expiry_broker_minute'] as const

/** `structural_cancel_reason_is_one_line`'s length. */
export const REASON_MAX_LENGTH = 200

/**
 * One line, trimmed of spaces, 1–200 characters — `structural_cancel_reason_is_one_line`: no line end, tab, NUL or Unicode
 * line/paragraph separator (data-integrity-reviewer's minor 1: SQLite's `length()` stops at a NUL). The form turns a pasted
 * tab or separator into a space before it sends (`reasonOf`), so he never meets the refusal.
 */
export const ReasonSchema = z.string().min(1).max(REASON_MAX_LENGTH)
  .refine((text) => !/[\r\n\t\0\u2028\u2029]/.test(text), 'one line — no line end, tab or separator')
  .refine((text) => text === text.replace(/^ +| +$/g, ''), 'trimmed of spaces')

/** What the form sends for «چرا»: a pasted tab or separator as a space, trimmed; empty is none. */
export function reasonOf(text: string): string | null {
  const one = text.replace(/[\r\n\t\0\u2028\u2029]/g, ' ').replace(/^ +| +$/g, '')
  return one === '' ? null : one
}

/** `plan_expiry_is_a_minute_of_the_day` — a minute of the broker's day. */
export const BrokerMinuteSchema = z.int().min(0).max(1439)

/** As the row and a #plan's payload declare them: null on everything written before 0079 (D-074). */
export const PLAN_CANCEL_PAYLOAD = {
  structural_cancel_price_scaled: ScaledPriceSchema.nullable().default(null),
  structural_cancel_reason: ReasonSchema.nullable().default(null),
  plan_expiry_broker_minute: BrokerMinuteSchema.nullable().default(null),
}

interface Cancelled {
  readonly entry_price_scaled: number | null
  readonly structural_cancel_price_scaled: number | null
  readonly structural_cancel_reason: string | null
}

/**
 * **The plan's structural cancel holds together** — 0079's CHECKs as sentences, run by `CardSchema` on the merged row, so
 * a patch that clears or moves the entry onto a level is refused here, by a sentence, before the table's CHECK. Every
 * row already satisfies them (the CHECKs), so a read never fails on them.
 */
export function assertPlanCancel(row: Cancelled, ctx: z.RefinementCtx): void {
  const say = (path: string, message: string): void => { ctx.addIssue({ code: 'custom', path: [path], message }) }
  const level = row.structural_cancel_price_scaled
  const entry = row.entry_price_scaled
  if (level !== null && entry === null) say('structural_cancel_price_scaled', 'a structural cancel is read against the entry — the plan needs one')
  if (level !== null && level === entry) say('structural_cancel_price_scaled', 'a structural cancel is above or below the entry, never the entry itself')
  if (row.structural_cancel_reason !== null && level === null) say('structural_cancel_reason', 'a reason goes with its structural cancel')
}

/**
 * **An invalidation on the plan's winning side of its entry**, now that the level is his to edit (0051's columns carry
 * no CHECK for it — one would rebuild `cards`, and plans already written may hold one: an entry he moved after the
 * build). Above a LONG's entry or below a SHORT's, SIG-A would judge it beyond at once. **At the entry is allowed**:
 * «ساخت #plan» puts the invalidation at the structure, which is the entry level itself for every untested level
 * (`structureOf`). A WRITE's rule, never a read's — `CardSchema` parses every row it reads, and an old row must still read:
 * the form says it under the box, the server refuses a create (never a restore's) and a patch that moves the entry, the
 * side or the invalidation itself (`card-build.ts`). Null when it holds.
 */
export function invalidationOffSide(row: {
  readonly direction: Direction | null
  readonly entry_price_scaled: number | null
  readonly invalidation_kind: InvalidationKind | null
  readonly invalidation_level_scaled: number | null
}): Direction | null {
  const { direction, entry_price_scaled: entry, invalidation_level_scaled: level } = row
  if (direction === null || entry === null || level === null) return null
  const winning = direction === 'LONG' ? level > entry : level < entry
  return winning ? direction : null
}
