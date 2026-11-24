import { lotsTextOf } from './protocol.ts'

/**
 * **A refused cancel, said** (EXEC-CANCEL-1, D-1089, D-1090) — one sentence for the page's toast and the server's desktop
 * window, so the two never say it differently (`FARSI_COPY_REVIEW.md` §148, APPROVED with the plan 2026-11-23): which
 * order, why — the refusal's own words (`refusal-words.ts`) — and that the order is still in MetaTrader. Never a claim
 * that it is gone; no money, no P&L. Pure: the caller hands the language's table. The ✖ is not in the sentence: the
 * toast draws its glyph, the window its mark in `--danger`.
 */
export interface NoticeWords {
  readonly refused: (order: string, why: string) => string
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
    brokerTime: (time: string) => `${time} broker time`,
    side: { LONG: 'buy', SHORT: 'sell' },
    join: ', ',
  },
  fa: {
    refused: (order: string, why: string) => `متاتریدر لغو سفارش ${order} را نپذیرفت: ${why} — سفارش هنوز در متاتریدر است.`,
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
