import { evenSplit } from '../schemas/plan-parts.ts'

/**
 * **R3: a block's lots can only lower the journal's own size** (SCAN-2, D-1265) — pure, in hundredths of a lot.
 *
 * `journal` is what the journal sizes the plan at itself (the ceiling's lots, SIZE-CEIL-1). The smaller of the two is applied.
 * Two halves above it are lowered together, in the block's proportion, the second rounded DOWN to the volume step and the first
 * the rest: neither half is ever above the block's figure for it, and their sum is never above the journal's.
 *
 * Core, not the `scan` module's: the plan form applies it while he has not touched the size.
 */
export interface BlockLots {
  readonly total: number
  /** The first half, of a block that parts its lots between two targets; null when it gives one figure. */
  readonly first: number | null
}

export interface LotsAnswer {
  /** The plan's total; null when the journal's own size is not known, or is none: then nothing is sized. */
  readonly total: number | null
  /** The first half; null on a one-target plan. */
  readonly first: number | null
  /** Whose figure was applied; null when nothing was. A tie is the block's. */
  readonly by: 'BLOCK' | 'JOURNAL' | null
  /** Two targets were asked for, and the total cannot be parted into two halves the symbol allows: one target. */
  readonly tooSmall: boolean
}

const NOTHING: LotsAnswer = { total: null, first: null, by: null, tooSmall: false }

/** `a × b / c`, rounded down to the step — exact: a 14-digit lot figure times another is past a double's integers. */
const shareOf = (a: number, b: number, c: number, step: number): number => Number((BigInt(a) * BigInt(b)) / BigInt(c) / BigInt(step)) * step

export function lotsRule(block: BlockLots | null, journal: number | null, symbol: { readonly lot_step: number; readonly min_lot: number }, twoTargets: boolean): LotsAnswer {
  if (journal === null) return NOTHING
  const own = Math.floor(journal / symbol.lot_step) * symbol.lot_step
  if (own <= 0) return NOTHING
  const fits = block !== null && block.total <= own
  const total = fits ? block.total : own
  const by = fits ? 'BLOCK' : 'JOURNAL'
  if (!twoTargets) return { total, first: null, by, tooSmall: false }

  const first = block === null || block.first === null
    ? evenSplit(total, symbol.lot_step)
    : fits ? block.first : total - shareOf(total, block.total - block.first, block.total, symbol.lot_step)
  const whole = first !== null && first >= symbol.min_lot && total - first >= symbol.min_lot
  return { total, first: whole ? first : null, by, tooSmall: !whole }
}
