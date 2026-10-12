import type { Deal, DealsSnapshot } from '../../shared/schemas/deal.ts'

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
 *   the one test that needs its absence (`day-sync-read.integration.test.ts`).
 * - `balance_deal_times` are his ten deposits, left out by the connector, at their real broker stamps
 *   (spike 21D's CSV: 09:08:11, then 09:11:11 to 09:11:27, all on the broker's 2026-10-06).
 *
 * The clock samples are the measurement itself: US30 and XAUUSD two seconds apart against one host
 * reading, which is why agreement is judged on the quarter-hour grid and not as equality.
 *
 * **`opening_orders` holds ONE row, and it carries no stop and no target — the terminal's truth** (D-319,
 * corrected on the owner's ruling, 2026-10-08). Until then this row said SL 4141.49 / TP 4151.99, "read off
 * his History tab" — but those are the values a History tab's *position* row shows at close, i.e. the exit
 * deal `342001982`'s `DEAL_SL`/`DEAL_TP`. Spike 21D read the order itself off his terminal: `sl 0.00, tp 0.00`.
 * He enters at market and sets the stop on the chart afterwards (Addendum A), so the opening order is empty
 * by how he trades. The 21C path that turns an order's stop into a risk is still proven — against
 * `SYNTHETIC_STOP_DEALS` below, which says it is synthetic. The other three openings are absent: no order was
 * read for them, which exercises the path where none is found.
 */
export const DEALS: DealsSnapshot = {
  // 9,928.63: `account_info().balance` at the end of his 10-06, which D-277 reconciled to the cent from the day's deals.
  account: {
    number: 53_196_379, company: 'Alpari', server: 'Alpari-MT5-Demo', currency: 'USD', trade_mode: 'DEMO', balance_minor: 992_863,
  },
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
  deals_refused: [],
  withheld_times: [],
  opening_orders: [{ order: 385_735_537, stop_scaled: null, target_scaled: null }],
  /**
   * His three cancelled pending orders, exactly as spike 21D's CSV read them off his terminal (day 23A):
   * the last is the Buy Stop 0.20 @ 4195.97 placed 15:17:53 and cancelled 16:33:56 (HAMRAH_DAY_SYNC_SPEC
   * §6). The day's market orders are left out here for the same reason as the three unmeasured opening
   * orders above: nothing in this fixture claims a row nobody read through the connector.
   */
  orders: [
    {
      ticket: 'ORDER:385835207', symbol: 'XAUUSD', placed_type: 'SELL_LIMIT', direction: 'SHORT', state: 'CANCELED',
      setup_unix: 1_791_299_781, done_unix: 1_791_299_798, position_id: null, volume_lots_hundredths: 15,
      price_scale: 100, entry_scaled: 419_418, stop_scaled: null, target_scaled: null,
    },
    {
      ticket: 'ORDER:385835371', symbol: 'XAUUSD', placed_type: 'SELL_LIMIT', direction: 'SHORT', state: 'CANCELED',
      setup_unix: 1_791_299_806, done_unix: 1_791_299_847, position_id: null, volume_lots_hundredths: 20,
      price_scale: 100, entry_scaled: 419_398, stop_scaled: null, target_scaled: null,
    },
    {
      ticket: 'ORDER:385836186', symbol: 'XAUUSD', placed_type: 'BUY_STOP', direction: 'LONG', state: 'CANCELED',
      setup_unix: 1_791_299_873, done_unix: 1_791_304_436, position_id: null, volume_lots_hundredths: 20,
      price_scale: 100, entry_scaled: 419_597, stop_scaled: null, target_scaled: null,
    },
  ],
  orders_refused: [],
  balance_deal_times: [
    1_791_277_691, 1_791_277_871, 1_791_277_873, 1_791_277_875, 1_791_277_876,
    1_791_277_879, 1_791_277_881, 1_791_277_883, 1_791_277_885, 1_791_277_887,
  ],
  /**
   * The same ten deposits, whole (day 23B-2): **1,000.00 each, measured** (D-277: ten deposits of 1000, Σ 10,000.00 =
   * his initial balance). Only the first ticket, `341932069`, was read off his terminal (the Python fixture's
   * `DEPOSIT`); **the other nine tickets are SYNTHETIC**, numbered on from it — nothing reads a deposit's ticket for
   * more than identity.
   */
  balance_deals: [
    1_791_277_691, 1_791_277_871, 1_791_277_873, 1_791_277_875, 1_791_277_876,
    1_791_277_879, 1_791_277_881, 1_791_277_883, 1_791_277_885, 1_791_277_887,
  ].map((stamp, index) => ({ ticket: `DEAL:${String(341_932_069 + index)}`, broker_time_unix: stamp, amount_minor: 100_000 })),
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

/**
 * **SYNTHETIC — not his.** His day with one change: the opening order of `DEAL:341997839` carries SL 4141.49 /
 * TP 4151.99 (the exit deal's stop, borrowed). Kept on the owner's ruling (D-319, 2026-10-08) so the 21C path —
 * an order's stop becomes the `#trade`'s stop, and the stop a risk of 5.25 USD — stays proven, now under a name
 * that cannot be mistaken for what his terminal answered.
 */
export const SYNTHETIC_STOP_DEALS: DealsSnapshot = {
  ...DEALS,
  opening_orders: [{ order: 385_735_537, stop_scaled: 414_149, target_scaled: 415_199 }],
}

/**
 * **His position 385781746 of 2026-10-06 — opened and closed by hand eleven seconds apart** (day 23B-1c). The
 * real case that `FARSI_COPY_REVIEW.md` §31 once cited as a deal that is "not a closing deal": `342040905` is
 * the exit, `OUT`, reason 0. Every field the classifier or the engine reads is **measured** — spike 21D's CSV,
 * read off his terminal (`deals_2026-10-06.csv`, rows 16 and 18): ticket, order, position, symbol, entry, type
 * (0 = BUY, 1 = SELL), volume 0.10, price 4157.70 / 4157.50, broker 13:36:04 / 13:36:15.
 *
 * **The money is NOT measured.** The CSV holds no commission, swap or profit, and they are written here as
 * zero only because the schema requires a number. No classifier reads them. A test that ever needs this
 * pair's money must ask for his History tab's figures first, never compute them from the prices.
 */
export const POSITION_385781746: readonly [Deal, Deal] = [
  {
    ticket: 'DEAL:342040841', order: 385_781_746, position_id: 385_781_746, symbol: 'XAUUSD',
    deal_type: 'BUY', entry: 'IN', price_scale: 100, price_scaled: 415_770, volume_lots_hundredths: 10,
    commission_minor: 0, swap_minor: 0, profit_minor: 0, fee_minor: 0, broker_time_unix: 1_791_293_764,
  },
  {
    ticket: 'DEAL:342040905', order: 385_781_814, position_id: 385_781_746, symbol: 'XAUUSD',
    deal_type: 'SELL', entry: 'OUT', price_scale: 100, price_scaled: 415_750, volume_lots_hundredths: 10,
    commission_minor: 0, swap_minor: 0, profit_minor: 0, fee_minor: 0, broker_time_unix: 1_791_293_775,
  },
]

/**
 * **SYNTHETIC — not his.** A second broker's day, shaped like the one he met on 2026-10-12 (INSTR-1): **XAUUSD quoted
 * to THREE decimals**, on login 96938. Only the shape is his — the login, the position number 12497401 and the third
 * decimal. Every price, ticket, time, cost and amount is made up, and chosen so the arithmetic can be done by hand:
 *
 *     DEAL:900012497  BUY  IN   0.02 lot  4187.692   commission -0.14   order stop 4182.982, target 4197.112
 *     DEAL:900012498  SELL OUT  0.02 lot  4192.402   commission -0.14   profit 9.42, reason 5 (target)
 *
 * 4192.402 − 4187.692 is 4710 points at a scale of 1000; × 2 hundredths × 10000 ÷ (1000 × 100) = 942. The net of the
 * close is 9.42 − 0.14 = 9.28. The times are `DEALS`' own two gold deals', so the day, the clock and the ten deposits
 * are that fixture's — nothing here is about them.
 */
export const SYNTHETIC_THREE_DECIMAL_LOGIN = 96_938
export const SYNTHETIC_THREE_DECIMAL_DEALS: DealsSnapshot = {
  ...DEALS,
  account: { ...DEALS.account, number: SYNTHETIC_THREE_DECIMAL_LOGIN, company: 'FeneFX', server: 'FeneFX-Server' },
  deals: [
    {
      ticket: 'DEAL:900012497', order: 12_497_401, position_id: 12_497_401, symbol: 'XAUUSD',
      deal_type: 'BUY', entry: 'IN', price_scale: 1000, price_scaled: 4_187_692, volume_lots_hundredths: 2,
      commission_minor: -14, swap_minor: 0, profit_minor: 0, fee_minor: 0, broker_time_unix: 1_791_286_533,
    },
    {
      ticket: 'DEAL:900012498', order: 12_497_402, position_id: 12_497_401, symbol: 'XAUUSD',
      deal_type: 'SELL', entry: 'OUT', price_scale: 1000, price_scaled: 4_192_402, volume_lots_hundredths: 2,
      commission_minor: -14, swap_minor: 0, profit_minor: 942, fee_minor: 0, broker_time_unix: 1_791_286_945, reason: 5,
    },
  ],
  opening_orders: [{ order: 12_497_401, stop_scaled: 4_182_982, target_scaled: 4_197_112 }],
  orders: [],
}
