-- 0069 — how a #trade's opening order was placed: MARKET, STOP or LIMIT (GREEN-4; the owner's plan-mode rulings of
-- 2026-11-13: the order type from the connector's own read of the deal's order, and past trades filled as their days
-- are synced; D-983).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. Week 2026-10-12's cleanest execution was a Sell Stop (W4, 2026-10-14); 2026-10-20 was all Market. Whether his
-- stop entries do better than his market ones is a STATS-1 question («by order type») the journal could not ask: the
-- type of the order that opened a position was read with every deal (the connector's day read returns each order's
-- MetaTrader type, `placed_type`) and kept nowhere.
--
-- WHAT CHANGES, AND ONLY THIS: one added column, NULL on every existing row. Added, so no rebuild (D-227, D-232); the
-- CHECK naming `kind` is the shape of 0051's, 0065's and 0068's, held by `sqlite-add-column-check.integration.test.ts`.
--
--   cards.order_type   MetaTrader's type of the order that opened the #trade's deal, in the journal's three words:
--                      BUY / SELL → MARKET, BUY_STOP / SELL_STOP → STOP, BUY_LIMIT / SELL_LIMIT → LIMIT. NULL when the
--                      order was not read (a trade he typed, an order the terminal did not return) and for a stop-limit
--                      (his executor places none; a fourth word only on his ruling) — never a guess. A broker fact, as
--                      `exit_reason` is: written by the day sync and the auto-record at the insert, or into a blank by
--                      the same read later (`card-order-type.ts`, D-497's blank-only pattern); never by a form, a patch
--                      or the repository's UPDATE. Not money: nothing about the balance, P/L or R reads it.
--
-- A LATER REBUILD OF `cards` must carry this column with its CHECKs.
--
-- Applied to his journal only by `pnpm db:migrate` (his release runs it), which takes a full image of the database
-- first (D-261b, D-294).

ALTER TABLE cards ADD COLUMN order_type TEXT DEFAULT NULL
  CONSTRAINT order_type_is_known
  CHECK ( order_type IS NULL OR order_type IN ('MARKET', 'STOP', 'LIMIT') )
  CONSTRAINT order_type_only_on_a_trade
  CHECK ( order_type IS NULL OR kind = 'TRADE' );
