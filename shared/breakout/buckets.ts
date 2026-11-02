import { NEWS_BLOCK_MINUTES } from '../news/calendar.ts'
import { BREAKOUT_APPROACHES, BREAKOUT_SESSIONS } from '../schemas/breakout.ts'
import { BREAKOUT_RULES } from './rules.ts'

/**
 * **BRK-3's buckets of BRK-1's snapshot** (STATS-1B, «پیش‌بینی بریک‌اوت», D-907) — beside `BREAKOUT_RULES`, so
 * BRK-STUDY-1 ports these exactly as it ports BRK-1's figures (the track's hard rule: a definition changes in both or in
 * neither). Every edge is a ratio, a count, an R of the card's own stop or a span of minutes — never a price (R3) — and
 * every one that BRK-1 or BRK-2 already holds is theirs, imported, never a second copy:
 *
 * - compression `< 0.60 / 0.60–0.80 / > 0.80` of ATR — BRK-3's own two edges, in BRK-1's unit (bp of ATR);
 * - touches `0 / 1 / 2 / 3+` — BRK-1's `touchCount` gives 0 for a level not visited in its window: a known value, its own
 *   cell, never folded into «نامعلوم»;
 * - approach and session — BRK-1's own ids, each its own cell;
 * - room `< / ≥` BRK-2's follow-through mark (1.5R of the plan's own stop): is there room for the move it is judged by;
 * - news `|minutes| < / ≥` SIG-A's news block (15).
 *
 * A figure BRK-1 could not read is null, and so is its bucket: «نامعلوم», its own cell, never a default.
 */
export const BREAKOUT_DIMENSIONS = ['compression', 'touches', 'approach', 'session', 'room', 'news'] as const
export type BreakoutDimension = (typeof BREAKOUT_DIMENSIONS)[number]

const { followR } = BREAKOUT_RULES.outcome

export const BREAKOUT_BUCKETS = {
  /** Compression edges in basis points of ATR (`brk_compression_bp`): 0.60 and 0.80, both inside the middle bucket. */
  compressionBp: { tightBelow: 6_000, looseAbove: 8_000 },
  /** The touch count from which the last bucket is "or more". */
  touchesOrMore: 3,
  /** BRK-2's follow-through mark — the room bucket's edge. */
  roomR: followR,
  /**
   * The same mark in hundredths of R, for the words that name the edge (the bucket itself cross-multiplies, never
   * divides). Whole while the mark's denominator divides 100 — `buckets.test.ts` holds that, so a mark that cannot be
   * said in hundredths is red, never rounded (data-integrity-reviewer, m2).
   */
  roomEdgeHundredths: Math.round((followR.num * 100) / followR.den),
  /** SIG-A's ±15 minutes — the news bucket's edge. */
  newsMinutes: NEWS_BLOCK_MINUTES,
} as const

/** Each dimension's keys in the order they are shown; a null key («نامعلوم») follows them. */
export const BUCKET_KEYS = {
  compression: ['TIGHT', 'MID', 'LOOSE'],
  touches: ['0', '1', '2', '3+'],
  approach: BREAKOUT_APPROACHES,
  session: BREAKOUT_SESSIONS,
  room: ['SHORT', 'ROOM'],
  news: ['NEAR', 'FAR'],
} as const satisfies Record<BreakoutDimension, readonly string[]>

/** The snapshot's figures a bucket reads, in the units `v_breakouts` prints them. */
export interface BucketFigures {
  readonly compression_bp: number | null
  readonly touch_count: number | null
  readonly approach: string | null
  readonly session: string | null
  readonly room_r_hundredths: number | null
  readonly news_minutes: number | null
}

const HUNDREDTHS = 100
const { compressionBp, touchesOrMore, roomR, newsMinutes } = BREAKOUT_BUCKETS

const BUCKET_OF: Record<BreakoutDimension, (figures: BucketFigures) => string | null> = {
  compression: ({ compression_bp: bp }) => (bp === null ? null : bp < compressionBp.tightBelow ? 'TIGHT' : bp <= compressionBp.looseAbove ? 'MID' : 'LOOSE'),
  touches: ({ touch_count: n }) => (n === null ? null : n >= touchesOrMore ? `${String(touchesOrMore)}+` : String(n)),
  approach: ({ approach }) => approach,
  session: ({ session }) => session,
  // room < num/den R  ⇔  room_hundredths × den < num × 100 — integers, no division
  room: ({ room_r_hundredths: room }) => (room === null ? null : room * roomR.den < roomR.num * HUNDREDTHS ? 'SHORT' : 'ROOM'),
  news: ({ news_minutes: minutes }) => (minutes === null ? null : Math.abs(minutes) < newsMinutes ? 'NEAR' : 'FAR'),
}

/** **Which bucket of `dimension` a snapshot is in** — a key of `BUCKET_KEYS`, or null when BRK-1 could not read it. */
export function bucketOf(dimension: BreakoutDimension, figures: BucketFigures): string | null {
  return BUCKET_OF[dimension](figures)
}
