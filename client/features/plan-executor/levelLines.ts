import type { ChartLevelLines } from '../../../shared/schemas/exec-send.ts'

/** Both off — a plan with no row, or a read not yet answered. */
export const NO_LEVEL_LINES: ChartLevelLines = { cancel: false, invalidation: false }

/** Which of the plan's two level lines the dialog offers a «روی چارت» for, now (none in the simulator). */
export interface LevelLinesOffered {
  /** The price condition holds a level he typed or the plan filled — a C line is a price to draw. */
  readonly cancel: boolean
  /** The plan has an invalidation — an I line is its level, the order does not carry it. */
  readonly invalidation: boolean
}

/**
 * **What the send asks of the plan's two level lines** (CHART-1, the plan's §5, commit 11; D-1135) — pure, the dialog's
 * one rule. Nothing offered: absent — the send writes nothing (the server's rule: absence never writes). One or both
 * offered: both flags, each the box he sees — ticked or not, `{ false, false }` included, for a present object writes —
 * and a line not offered now keeps what is stored, so a send never clears a line he could not see.
 */
export function levelLinesOfSend(offered: LevelLinesOffered, shown: ChartLevelLines, stored: ChartLevelLines): ChartLevelLines | undefined {
  if (!offered.cancel && !offered.invalidation) return undefined
  return {
    cancel: offered.cancel ? shown.cancel : stored.cancel,
    invalidation: offered.invalidation ? shown.invalidation : stored.invalidation,
  }
}
