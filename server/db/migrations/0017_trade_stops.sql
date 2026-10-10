-- 0017 — a #trade's stops, each from its own source (day 23C-2, HAMRAH_DAY_SYNC_SPEC Addendum A, D-371, D-375).
--
-- Migrations are APPEND-ONLY. Never edit this file once it has run anywhere; add a new numbered file instead.
--
-- "Stop when set" stays where it always was, in `stop_price_scaled` / `target_price_scaled`: risk and R:R read those,
-- so they are computed from the first stop and nothing in the risk code changes. What 0017 adds is where that stop came
-- from, and the two stops that are shown and never used for risk:
--
--   stop_source            ORDER / RECORDER / TERMINAL_LOG — who saw the stop being set    NULL = typed, or none
--   stop_set_broker_time   that instant on the broker's clock, NO offset                    NULL with the source
--                          (verbatim from the order or the recorder; from the log, his wall clock placed on the
--                          broker's by the offset history, which may have been assumed — D-377)
--   startup_stop_scaled    the open position's SL when the recorder started ("seen at startup")
--   startup_target_scaled  its TP then
--   close_stop_scaled      DEAL_SL of the last closing deal ("stop at close")
--   close_target_scaled    DEAL_TP of it
--
-- Six, not eight: `scope-warden` cut a time for the startup and close values (D-371). "Minutes without a stop" is
-- derived on display from `stop_set_broker_time − mt5_broker_time`, never stored as a verdict (Addendum A).
--
-- Only the day sync writes them, blank-only (`card-stops.ts`): no form or route may send them (`card-input.ts`).
--
-- `ALTER TABLE … ADD COLUMN` only — the shape of 0012 and 0016. No rebuild, no DROP TABLE, so none of the cascade
-- hazard in ARCHITECTURE.md §3. Every existing row reads NULL for all six, which is what they are. A CHECK naming
-- another column is allowed on ADD COLUMN (D-227) and is tested against the rows already there; all six are NULL on
-- every one of them, so all pass.
--
-- ## The CHECKs, each named so `refusedBy` can say which fired (0008's reason, 0012's practice)
--
-- - Every column is a #trade's only. The kind-conditional rule in `card.ts` says the same from the registry.
-- - `stop_source` is one of three words, and **a source with no stop is refused**: the source describes the stop.
-- - **The source and its time are null together.** One without the other is provenance pulled apart.
-- - The time is 0012's bare broker clock, with no offset (D-276).
-- - A price is positive, and **needs its symbol** (0003's rule: a scaled integer with no instrument is not a price).
-- - The startup and close stops are NOT held to the losing side of the entry: a stop moved to break-even, or trailed
--   into profit, is a real value there. Only `stop_price_scaled` is (0002), and it is the one risk reads.
--
-- Applied to his journal only by `pnpm db:migrate` (D-294), which takes the pre-migration image first (D-261b).

ALTER TABLE cards ADD COLUMN stop_source TEXT
  CONSTRAINT stop_source_only_on_a_trade
  CHECK (stop_source IS NULL OR kind = 'TRADE')
  CONSTRAINT stop_source_is_known
  CHECK (stop_source IS NULL OR stop_source IN ('ORDER', 'RECORDER', 'TERMINAL_LOG'))
  CONSTRAINT stop_source_has_its_stop
  CHECK (stop_source IS NULL OR stop_price_scaled IS NOT NULL);

ALTER TABLE cards ADD COLUMN stop_set_broker_time TEXT
  CONSTRAINT stop_time_has_its_source
  CHECK ((stop_set_broker_time IS NULL) = (stop_source IS NULL))
  CONSTRAINT stop_time_has_no_offset
  CHECK ( stop_set_broker_time IS NULL OR
          stop_set_broker_time GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]' );

ALTER TABLE cards ADD COLUMN startup_stop_scaled INTEGER
  CONSTRAINT startup_stop_is_a_trade_price
  CHECK (startup_stop_scaled IS NULL OR (kind = 'TRADE' AND startup_stop_scaled > 0 AND symbol IS NOT NULL));

ALTER TABLE cards ADD COLUMN startup_target_scaled INTEGER
  CONSTRAINT startup_target_is_a_trade_price
  CHECK (startup_target_scaled IS NULL OR (kind = 'TRADE' AND startup_target_scaled > 0 AND symbol IS NOT NULL));

ALTER TABLE cards ADD COLUMN close_stop_scaled INTEGER
  CONSTRAINT close_stop_is_a_trade_price
  CHECK (close_stop_scaled IS NULL OR (kind = 'TRADE' AND close_stop_scaled > 0 AND symbol IS NOT NULL));

ALTER TABLE cards ADD COLUMN close_target_scaled INTEGER
  CONSTRAINT close_target_is_a_trade_price
  CHECK (close_target_scaled IS NULL OR (kind = 'TRADE' AND close_target_scaled > 0 AND symbol IS NOT NULL));
