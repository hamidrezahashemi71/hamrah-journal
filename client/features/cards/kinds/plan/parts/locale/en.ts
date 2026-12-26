import type { Direction } from '../../../../../../../shared/schemas/primitives.ts'

/**
 * A plan's second target and its two halves (PLAN-PARTS-2, D-1236) — `FARSI_COPY_REVIEW.md` §183, APPROVED 2026-12-26. «هدف دوم» and
 * «حجم نیمهٔ اول» are the history's names too (`labels-agree.test.ts`); `TP1` and `TP2` are MetaTrader's `TP`, numbered.
 */
const en = {
  form: {
    add: '+ Second target',
    remove: 'Remove the second target',
    target2: 'Second target',
    part1: 'First half',
    part2: 'Second half',
  },
  refuse: {
    empty: 'Write the second target, or remove it.',
    needsFirst: 'Write the side and the first target first.',
    notBeyond: { LONG: 'The second target must be above the first.', SHORT: 'The second target must be below the first.' } satisfies Record<Direction, string>,
    needsTotal: 'Write the plan’s volume first.',
    emptyHalf: 'Write the first half’s volume.',
    range: 'The first half must be less than the whole volume.',
    tooSmall: 'This volume is too small to split in two.',
  },
  card: {
    half: { 1: 'First half', 2: 'Second half' } as const,
    stopByHand: 'After the first target, move the second half’s stop to the entry yourself — the executor does not change an open position.',
    notDrawn: 'The second target is not drawn on MetaTrader’s chart.',
  },
}

export default en
