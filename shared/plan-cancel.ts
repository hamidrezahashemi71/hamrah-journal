import { brokerDayStart } from './broker-day.ts'
import type { CancelWhen } from './executor/protocol.ts'

/**
 * **A #plan's structural cancel and its own expiry time, as rules** (PLAN-CANCEL-1A, D-1043, D-1045) — pure (rule 8):
 * the form, the engine, the lapse pass and the send dialog read the same sentences.
 *
 * **Its meaning, in one sentence (SPEC.md):** before the plan fills, a touch of its structural level makes it void — the
 * side read against the entry: below the entry, a touch is the Bid at or below the level; above it, at or above. Never
 * stored on the card: the entry is, and a level never equals it (0079's CHECK).
 */
export function cancelWhenOf(levelScaled: number, entryScaled: number): CancelWhen | null {
  if (levelScaled === entryScaled) return null
  return levelScaled < entryScaled ? 'LE' : 'GE'
}

/** A Bid at or beyond the level on its side: the touch, inclusive — the EA's own comparison (`ExecPriceReached`). */
export const touches = (bidScaled: number, levelScaled: number, when: CancelWhen): boolean =>
  when === 'LE' ? bidScaled <= levelScaled : bidScaled >= levelScaled

/**
 * **The price has already passed the level he writes** — the form's one refusal that needs the market (his ruling of
 * 13:32: "one the price has already passed when it is written is refused"): the Bid of a quote read just before the save
 * already touches it. Judged only on a fresh quote (`QUOTE_FRESH_MS`); with none the save goes on (scope-warden's cut),
 * and the engine's first settled bar decides honestly. The server cannot read a quote (D-241): this is the form's.
 */
export function passedAlready(levelScaled: number, entryScaled: number, bidScaled: number): boolean {
  const when = cancelWhenOf(levelScaled, entryScaled)
  return when !== null && touches(bidScaled, levelScaled, when)
}

/** A STRUCTURAL_CANCEL the engine kept, as the lapse rule reads it: the level and side it judged, and its instant. */
export interface StructuralTouch {
  readonly level_scaled: number | null
  readonly cancel_when: CancelWhen | null
  readonly firedMs: number
}

/**
 * **The touch that voids the plan as it stands now** (data-integrity-reviewer's M2) — the kept touch only if it is of the
 * level the plan holds now, on the side that level is read on now, and after that level was set (`sinceMs`, the level's
 * own moment). A touch of a level he has since replaced or moved across — recorded while his form was open, say — is
 * history: the card still shows it, and it closes nothing. Once per plan (D-860): the cancel is then spent.
 */
export function liveTouchMs(touch: StructuralTouch | null, plan: { readonly structural_cancel_price_scaled: number | null; readonly entry_price_scaled: number | null }, sinceMs: number): number | null {
  const level = plan.structural_cancel_price_scaled
  if (touch === null || level === null || plan.entry_price_scaled === null) return null
  if (touch.level_scaled !== level || touch.cancel_when !== cancelWhenOf(level, plan.entry_price_scaled)) return null
  return touch.firedMs >= sinceMs ? touch.firedMs : null
}

/** How old a quote may be for the form to judge a level against it — `readJudgedQuote`'s ten seconds. */
export const QUOTE_FRESH_MS = 10_000

const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/

/** «ساعت انقضا» as he types it — `HH:MM`, the send dialog's own pattern (`conditions.ts`) — as a minute; null when it is not one. */
export function brokerMinuteOf(text: string): number | null {
  const match = CLOCK.exec(text.trim())
  if (match === null) return null
  return Number(match[1]) * 60 + Number(match[2])
}

/** A broker minute as the send dialog's HH:MM. */
export function brokerClockOf(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`
}

/**
 * **A plan's own expiry as an instant** (his answer of 2026-11-20: a plan never placed closes «منقضی شد» at it) — that
 * minute of the broker's clock on the broker day the plan was written, read with the broker's offset from UTC in force
 * that day (the pass's measured clock, `offsetFor`). Null when the broker's clock is unknown: no close by a clock that
 * cannot be read (as the trigger's day, D-1030).
 */
export function ownExpiryMs(createdAtMs: number, minute: number | null, offsetMinutes: number | null): number | null {
  if (minute === null || offsetMinutes === null) return null
  const writtenBroker = Math.floor(createdAtMs / 1000) + offsetMinutes * 60
  return (brokerDayStart(writtenBroker) + minute * 60 - offsetMinutes * 60) * 1000
}
