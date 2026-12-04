import type { JournalReason, OrderEndWhy } from './order-end.ts'

/**
 * **An order that ended unfilled, in his words** (ORDER-END-1 part 2, D-1138) — one table for the desktop window and the day
 * page's toast, as `shared/executor/turn-up-notice.ts` is for EXEC-SENT-1. English is the source (O4). The why is the card's
 * own approved words (plan-executor's locale: `status.EXPIRED` / `.REMOVED`, `card.removedPrice`, `cancelled`, `reasons`):
 * «منقضی شد», «برداشته شد: Bid به {level} رسید» (its « · {time} بروکر» left out — the window says the time itself), «لغو شد:
 * {reason}» and the reasons; the broker minute is §148 row 4 /
 * §150 row 18. NEW, `FARSI_COPY_REVIEW.md` §159 — APPROVED by the owner 2026-12-04, as proposed: the line's order (row 4) and the English «Cancelled: {reason}»
 * (row 5; the card's English says "Cancel sent", which an ended order is past). Latin digits; never a price of his position,
 * never money.
 */
export interface OrderEndWords {
  /** «{time} · {why} · {symbol} {side} · {ref}» — a part that is missing is left out with its «·», never "null". */
  readonly line: (parts: readonly (string | null)[]) => string
  readonly expired: string
  readonly removed: string
  readonly removedPrice: (level: string) => string
  readonly cancelled: (reason: string) => string
  readonly reasons: Readonly<Record<JournalReason, string>>
  readonly side: { readonly LONG: string; readonly SHORT: string }
  readonly brokerTime: (time: string) => string
}

const line = (parts: readonly (string | null)[]): string => parts.filter((part): part is string => part !== null && part !== '').join(' · ')

export const ORDER_END_WORDS: Readonly<Record<'fa' | 'en', OrderEndWords>> = {
  en: {
    line,
    expired: 'Expired',
    removed: 'Removed',
    removedPrice: (level) => `Removed: the Bid reached ${level}`,
    cancelled: (reason) => `Cancelled: ${reason}`,
    reasons: { PLAN_CLOSED: 'the plan closed', GATE_R1: 'daily loss limit', GATE_R6: 'the day’s trade limit', GATE_R29: 'rule Q1', GATE_R9: 'the day’s budget', DAY_END: 'end of day' },
    side: { LONG: 'buy', SHORT: 'sell' },
    brokerTime: (time) => `${time} broker time`,
  },
  fa: {
    line,
    expired: 'منقضی شد',
    removed: 'برداشته شد',
    removedPrice: (level) => `برداشته شد: Bid به ${level} رسید`,
    cancelled: (reason) => `لغو شد: ${reason}`,
    reasons: { PLAN_CLOSED: 'پلن بسته شد', GATE_R1: 'حد ضرر روزانه', GATE_R6: 'سقف معاملات روز', GATE_R29: 'قانون Q1', GATE_R9: 'بودجهٔ روز', DAY_END: 'پایان روز' },
    side: { LONG: 'خرید', SHORT: 'فروش' },
    brokerTime: (time) => `${time} بروکر`,
  },
}

/** The why, worded: the level's form when the row names its level, else the bare «برداشته شد». */
export function orderEndWhyText(why: OrderEndWhy, words: OrderEndWords): string {
  if (why.cause === 'EXPIRED') return words.expired
  if (why.cause === 'PRICE') return why.level === null ? words.removed : words.removedPrice(why.level)
  return words.cancelled(words.reasons[why.reason])
}
