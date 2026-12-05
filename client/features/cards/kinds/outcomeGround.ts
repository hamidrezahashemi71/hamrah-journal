import type { CardGround } from '../../../design/index.ts'

/**
 * **A card's outcome ground** (UX-11 item 17, D-1065; UX-13 item 2, D-1151) — the one rule a #plan, its #trade and that
 * trade's #results wear: a figure's sign, profit or loss — none at exactly 0 (his breakeven answer), none while the
 * figure is veiled (the colour would give the sign away, law 1). Each kind's ground (`plan/ground.ts`, `trade/ground.ts`,
 * `result/ground.ts`) decides WHICH figure, and when; this, how it reads. Never decided by the shell.
 */
export function outcomeGroundOf(netMinor: number, veiled: boolean): CardGround {
  if (veiled || netMinor === 0) return 'plain'
  return netMinor > 0 ? 'profit' : 'loss'
}
