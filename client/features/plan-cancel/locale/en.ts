import type { Direction } from '../../../../shared/schemas/primitives.ts'

/**
 * **«لغو ساختاری» — the plan form's box, the card's line** (PLAN-CANCEL-1A, D-1043, D-1046) — `FARSI_COPY_REVIEW.md` §138,
 * APPROVED 2026-11-20 (as written). Figures and times are Latin (UX rule 5); a broker time says so.
 */
const en = {
  box: {
    /** His words (13:32): the box, closed until he opens it. */
    title: 'Structural cancel (optional)',
    level: 'Cancel on a touch of',
    why: 'Why',
    expiry: 'Expiry time',
    expiryHint: 'Broker time, HH:MM. «MetaTrader» opens with it; a plan not sent closes as «Expired» at it.',
    expiryPlaceholder: 'HH:MM',
    invalidation: 'Invalidation after the fill',
    kindLabel: 'Invalidation kind',
    kinds: { M5_CLOSE_BEYOND: 'M5 close', TRADES_BEYOND: 'Trades' },
    invalidationLevel: 'Invalidation level',
    /** P2: the derivation's figure, or his own. */
    fromStructure: 'From the structure',
    manual: 'By hand',
  },
  /** The closed box's one line — only the parts that hold a value, joined by « · ». */
  summary: {
    level: (level: string): string => `touch ${level}`,
    expiry: (time: string): string => `until ${time}`,
    invalidation: {
      M5_CLOSE_BEYOND: { LONG: (level: string): string => `invalidation: M5 close below ${level}`, SHORT: (level: string): string => `invalidation: M5 close above ${level}` },
      TRADES_BEYOND: { LONG: (level: string): string => `invalidation: trades below ${level}`, SHORT: (level: string): string => `invalidation: trades above ${level}` },
    },
  },
  refuse: {
    equalsEntry: 'The structural cancel is the entry itself — put it above or below the entry.',
    needsEntry: 'A structural cancel is read against the entry — write the entry first.',
    reasonAlone: 'A reason needs its level — write the level, or clear the reason.',
    reasonLong: 'At most 200 characters.',
    passed: (bid: string): string => `The price has already passed this level (Bid ${bid}).`,
    expiry: 'A time as HH:MM, broker time.',
    invKind: 'Choose its kind.',
    invSide: { LONG: 'For a buy, the invalidation is at or below the entry.', SHORT: 'For a sell, the invalidation is at or above the entry.' } satisfies Record<Direction, string>,
  },
  card: {
    line: (level: string): string => `Structural cancel: touch ${level}`,
    until: (time: string): string => `until ${time} broker time`,
    expiryOnly: (time: string): string => `Expiry time: ${time} broker time`,
    spent: 'touched once — no longer watched',
    /** A live order that does not carry what the plan says (his ruling of 13:32, item 5). */
    mismatch: (parts: string): string => `The live order does not carry this: ${parts}`,
  },
}

export default en
