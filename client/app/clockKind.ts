/**
 * **Which clock the page's `Date` is** (GUARD-BOX-1 C5; D-1143) — a core slot. On the simulator's page `Date` is the
 * played clock (D-735), which runs at its own speed, so a wall-clock age means nothing there. The `sim` module marks it
 * once, on load (`client/features/sim/simClock.ts`); core reads it and never imports `sim` (C13: the module reaches into
 * core, never the other way). Unmarked — his journal — the clock is the real one.
 */
let played = false

export function markPlayedClock(): void {
  played = true
}

export function isPlayedClock(): boolean {
  return played
}
