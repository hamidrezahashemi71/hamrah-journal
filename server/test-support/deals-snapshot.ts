import type { DealsSnapshot } from '../../shared/schemas/deal.ts'

/**
 * **His own 2026-10-06 history, as the connector really answered it.** Login 53196379,
 * Alpari-MT5-Demo, read through the real connector against the live terminal — the same rows the
 * Python fixtures hold, so both sides of the wire are checked against one set of numbers.
 *
 * Keep them exactly:
 *
 * - `DEAL:341997839` / `DEAL:342001982` are the pair D-270 settled the gold multiplier with, and their
 *   commission is what closed that decision's open question: **-0.07 in, -0.07 out**, read from the
 *   field instead of inferred by subtracting a balance movement from a profit.
 * - `DEAL:342074340` is 0.15 lot at **-1.13**, where "seven dollars per lot per side" predicts -1.05.
 *   It is the counter-example that keeps a per-lot rate out of this codebase.
 * - `DEAL:342046468` is **US30** — position 385787639, the fill that proves migration 0013's multiplier
 *   (D-274). Until day 22 the journal had no row for it (D-273) and it was here to be refused by the
 *   broker's exact string; since 0013 it is offered, and that refusal is proved by deleting the row in
 *   the one test that needs its absence (`terminal-deals.integration.test.ts`).
 * - `balance_deals_omitted: 10` is his ten deposits, left out by the connector and counted.
 *
 * The clock samples are the measurement itself: US30 and XAUUSD two seconds apart against one host
 * reading, which is why agreement is judged on the quarter-hour grid and not as equality.
 *
 * **`opening_orders` holds ONE row, and the other three openings are deliberately absent** (21C). Order
 * `385735537` is the one whose stop and target he read off his History tab on 2026-10-07 — SL 4141.49,
 * TP 4151.99 — and it is what gives a recorded `#trade` a risk and an R:R at all. The other three were
 * never measured, and a fixture whose docstring says it is what the connector really answered is the last
 * place to put a number nobody read. Their absence is not a gap either: it is what exercises the path
 * where no order is found, the stop box opens empty, and the fill is still offered.
 */
export const DEALS: DealsSnapshot = {
  account: { number: 53_196_379, company: 'Alpari', server: 'Alpari-MT5-Demo', currency: 'USD', trade_mode: 'DEMO' },
  deals: [
    {
      ticket: 'DEAL:341997839', order: 385_735_537, position_id: 385_735_537, symbol: 'XAUUSD',
      deal_type: 'BUY', entry: 'IN', price_scale: 100, price_scaled: 414_674, volume_lots_hundredths: 1,
      commission_minor: -7, swap_minor: 0, profit_minor: 0, fee_minor: 0, broker_time_unix: 1_791_286_533,
    },
    {
      ticket: 'DEAL:342001982', order: 385_739_954, position_id: 385_735_537, symbol: 'XAUUSD',
      deal_type: 'SELL', entry: 'OUT', price_scale: 100, price_scaled: 415_200, volume_lots_hundredths: 1,
      commission_minor: -7, swap_minor: 0, profit_minor: 526, fee_minor: 0, broker_time_unix: 1_791_286_945,
    },
    {
      ticket: 'DEAL:342046468', order: 385_787_639, position_id: 385_787_639, symbol: 'US30',
      deal_type: 'BUY', entry: 'IN', price_scale: 10, price_scaled: 515_509, volume_lots_hundredths: 1,
      commission_minor: -1, swap_minor: 0, profit_minor: 0, fee_minor: 0, broker_time_unix: 1_791_294_662,
    },
    {
      ticket: 'DEAL:342074340', order: 385_816_903, position_id: 385_816_903, symbol: 'XAUUSD',
      deal_type: 'BUY', entry: 'IN', price_scale: 100, price_scaled: 417_353, volume_lots_hundredths: 15,
      commission_minor: -113, swap_minor: 0, profit_minor: 0, fee_minor: 0, broker_time_unix: 1_791_297_973,
    },
    {
      ticket: 'DEAL:342133428', order: 385_878_713, position_id: 385_816_903, symbol: 'XAUUSD',
      deal_type: 'SELL', entry: 'OUT', price_scale: 100, price_scaled: 416_098, volume_lots_hundredths: 15,
      commission_minor: -112, swap_minor: 0, profit_minor: -18_825, fee_minor: 0, broker_time_unix: 1_791_304_219,
    },
  ],
  opening_orders: [{ order: 385_735_537, stop_scaled: 414_149, target_scaled: 415_199 }],
  balance_deals_omitted: 10,
  clock: {
    samples: [
      { symbol: 'US30', quote_time: 1_791_313_382, host_unix_ms: 1_791_302_584_123 },
      { symbol: 'XAUUSD', quote_time: 1_791_313_384, host_unix_ms: 1_791_302_584_123 },
    ],
    recheck: { symbol: 'US30', quote_time: 1_791_313_385, host_unix_ms: 1_791_302_585_624 },
  },
}

/** The same read on a market that is closed: the quote stands still across the two readings. */
export const DEALS_CLOCK_STUCK: DealsSnapshot = {
  ...DEALS,
  clock: { ...DEALS.clock, recheck: { symbol: 'US30', quote_time: 1_791_313_382, host_unix_ms: 1_791_302_585_624 } },
}
