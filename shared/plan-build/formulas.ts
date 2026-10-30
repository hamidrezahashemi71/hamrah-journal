/**
 * **The named formulas a built #plan's figures come from** (PLAN-3, D-836). Pure, integers at the instrument's scale.
 *
 * Each is one line, named, so a stored derivation can be checked against the same arithmetic that made it
 * (`assertPlanSourcesHold`) and the card can say which one gave a figure. There is deliberately no formula that
 * multiplies the stop distance into a target: a target is a level of the bar pack or a measured move between two of
 * them — never 2× the stop (the 2026-09-17 lesson «تارگت از ساختار، نه از حساب», D-835).
 */
type Side = 'LONG' | 'SHORT'

/** k × ATR, k in hundredths, rounded AWAY from the structure — a buffer is never less than its factor says. */
export const bufferScaled = (kHundredths: number, atrScaled: number): number => Math.ceil((kHundredths * atrScaled) / 100)

/** The stop: beyond the structure on the losing side, by the buffer. */
export const stopFrom = (structureScaled: number, buffer: number, side: Side): number =>
  side === 'LONG' ? structureScaled - buffer : structureScaled + buffer

/**
 * Measured move 1×: the height from the level on the losing side up to the entry's level, projected once more beyond
 * it — `level + (level − from)` for a LONG, the mirror for a SHORT; both are `2·level − from`.
 */
export const measuredMoveFrom = (levelScaled: number, fromScaled: number): number => 2 * levelScaled - fromScaled

/** Leg 1, shown as 1R: one stop distance beyond the entry. A line on the card and in «قواعد اجرا», never a stored target. */
export const oneRFrom = (entryScaled: number, stopScaled: number): number => 2 * entryScaled - stopScaled

/** Whether `price` lies strictly beyond `from` in the trade's direction. */
export const beyond = (price: number, from: number, side: Side): boolean => (side === 'LONG' ? price > from : price < from)
