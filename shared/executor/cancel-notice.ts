import { lotsTextOf, type RefusalCode } from './protocol.ts'
import { refusalWordsOf, type RefusalWords } from './refusal-words.ts'

/**
 * **A refused cancel, said** (EXEC-CANCEL-1, D-1089, D-1090) — one sentence for the page's toast and the server's desktop
 * window, so the two never say it differently (`FARSI_COPY_REVIEW.md` §148, APPROVED with the plan 2026-11-23): which
 * order, why — the refusal's own words (`refusal-words.ts`) — and that the order is still in MetaTrader. Never a claim
 * that it is gone; no money, no P&L. Pure: the caller hands the language's table. The ✖ is not in the sentence: the
 * toast draws its glyph, the window its mark in `--danger`. **The journal's own cancel, when it gave up** (EXEC-CANCEL-2,
 * D-1100; `FARSI_COPY_REVIEW.md` §151 string 2, PROPOSED): the same sentence with its tries — said once, at its last try.
 */
export interface NoticeWords {
  readonly refused: (order: string, why: string) => string
  /** `tries` is `CANCEL_TRIES`, handed in — never a literal in the copy. */
  readonly gaveUp: (tries: string, order: string, why: string) => string
  /** The window's quiet line: the moment of MetaTrader's answer, on the broker's clock. */
  readonly brokerTime: (time: string) => string
  /** The plan's own words for its side (approved). */
  readonly side: { readonly LONG: string; readonly SHORT: string }
  /** Between a CANCEL_ALL's orders. */
  readonly join: string
}

export const CANCEL_NOTICE_WORDS: { readonly en: NoticeWords; readonly fa: NoticeWords } = {
  en: {
    refused: (order: string, why: string) => `MetaTrader refused to cancel ${order}: ${why} — the order is still in MetaTrader.`,
    gaveUp: (tries: string, order: string, why: string) => `The journal tried ${tries} times and MetaTrader refused to cancel ${order}: ${why} — the order is still in MetaTrader.`,
    brokerTime: (time: string) => `${time} broker time`,
    side: { LONG: 'buy', SHORT: 'sell' },
    join: ', ',
  },
  fa: {
    refused: (order: string, why: string) => `متاتریدر لغو سفارش ${order} را نپذیرفت: ${why} — سفارش هنوز در متاتریدر است.`,
    gaveUp: (tries: string, order: string, why: string) => `ژورنال ${tries} بار تلاش کرد و متاتریدر لغو سفارش ${order} را نپذیرفت: ${why} — سفارش هنوز در متاتریدر است.`,
    brokerTime: (time: string) => `${time} بروکر`,
    side: { LONG: 'خرید', SHORT: 'فروش' },
    join: '، ',
  },
}

/** What names an order: its plan's symbol, side and lots. */
export interface NamedOrder {
  readonly symbol: string | null
  readonly direction: 'LONG' | 'SHORT' | null
  readonly lots_hundredths: number | null
  /** `ORDER:<n>` — the name of last resort, for an order whose plan is gone for good (M6). */
  readonly ticket: string | null
}

/** «XAUUSD فروش 0.16» / "XAUUSD sell 0.16"; an order whose plan is gone, by its ticket «#405048097». */
export function orderNameOf(order: NamedOrder, words: NoticeWords): string {
  const side = order.direction === null ? null : words.side[order.direction]
  const lots = order.lots_hundredths === null ? null : lotsTextOf(order.lots_hundredths)
  const parts = [order.symbol, side, lots].filter((part): part is string => part !== null)
  if (parts.length > 0) return parts.join(' ')
  return order.ticket === null ? '' : `#${order.ticket.replace(/^ORDER:/u, '')}`
}

/** A refused cancel as the desktop window says it: which orders, why, and MetaTrader's moment of it. */
export interface RefusedCancelFacts {
  readonly orders: readonly NamedOrder[]
  readonly code: RefusalCode
  readonly retcode: number | null
  /** The answer's `at_broker` — the broker's wall clock, `YYYY-MM-DDTHH:MM:SS`. */
  readonly atBroker: string
  /** The journal's tries when it gave up at its last (`triesSaidOf`); null — his own, or a code no try could change. */
  readonly tries: number | null
}

/** **The one sentence of a refused cancel** — the window's line and the page's toast alike: today's, or the journal's with its tries. */
export function refusedSentenceOf(names: string, why: string, tries: number | null, words: NoticeWords): string {
  return tries === null ? words.refused(names, why) : words.gaveUp(String(tries), names, why)
}

/**
 * **The desktop window's notice of a refused cancel** (D-1090): one line — the page toast's own sentence, the orders of one
 * moment named together (a CANCEL_ALL's; EXEC-CANCEL-2: the tick's last refusals of one code) — and the quiet line where a
 * tip's mentor sits: «10:56 بروکر».
 */
export function cancelNoticeOf(facts: RefusedCancelFacts, words: NoticeWords, refusal: RefusalWords): { readonly lines: readonly string[]; readonly quiet: string } {
  const names = facts.orders.map((order) => orderNameOf(order, words)).join(words.join)
  return { lines: [refusedSentenceOf(names, refusalWordsOf(facts.code, facts.retcode, refusal), facts.tries, words)], quiet: words.brokerTime(facts.atBroker.slice(11, 16)) }
}
