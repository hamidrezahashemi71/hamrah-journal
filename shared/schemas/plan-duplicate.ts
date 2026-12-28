import { z } from 'zod'

/**
 * **«تکثیر», as it is asked and answered** (PLAN-DUP-1, D-1116). Why it is not offered: `orders` — an order of the plan's, or
 * of an alternative to it, is or may be in MetaTrader, or that alternative filled (the executor's own reader; D-1275), so a second
 * one would double it; `state` —
 * the plan filled, was recorded as a trade, or was marked «از دست رفت»: neither open nor ended without a trade.
 */
export const DUPLICATE_REFUSALS = ['orders', 'state'] as const
export type DuplicateRefusal = (typeof DUPLICATE_REFUSALS)[number]

/** `GET /api/cards/:id/duplicate` — what the card's «…» asks as it opens. */
export type DuplicateOffer = { readonly offered: true } | { readonly offered: false; readonly why: DuplicateRefusal }

/** The press. `language` is the page's, for the one line a duplicate made on another day carries in its text. */
export const DuplicateInputSchema = z.strictObject({ language: z.enum(['en', 'fa']) })
