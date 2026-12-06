/**
 * **Which clock the page's `Date` is** (GUARD-BOX-1 C5; D-1143) — a core slot. On the simulator's page `Date` is the
 * played clock (D-735), which runs at its own speed, so a wall-clock age means nothing there. The `sim` module marks it
 * once, on load (`client/features/sim/simClock.ts`); core reads it and never imports `sim` (C13: the module reaches into
 * core, never the other way). Unmarked — his journal — the clock is the real one.
 *
 * **And its broker offset** (CLOCK-1 C3a, D-1168): the day's clock draws the played instant at the played day's offset —
 * the simulator's own, read when asked (it follows the replay), never the journal's stored one. Null until the simulator
 * has said it, and on his journal's page.
 */
let played = false
let offsetOf: () => number | null = () => null

export function markPlayedClock(readOffset: () => number | null = () => null): void {
  played = true
  offsetOf = readOffset
}

export function isPlayedClock(): boolean {
  return played
}

/** The played clock's broker offset in minutes, as the simulator says it now; null on his journal's page or before it has. */
export function playedOffset(): number | null {
  return played ? offsetOf() : null
}
