-- 0094 — RISK-FRAME-1: his risk frame per symbol (owner's brief and rulings, 2026-12-16 16:08–16:30; the plan
-- `specs\plans\RISK-FRAME-1_PLAN.md` §2.1 and §5; D-1207).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHAT. Two numbers he types on Settings → «حساب» → «ریسک هر نماد», in basis points of the broker day's start balance:
--   risk_per_trade_bp  the most one trade on this symbol may risk to its stop (R4, S3's symbol clause, «پنل», R11's
--                      allowance and the plan form judge by the smaller of it and the account's own limit)
--   day_loss_max_bp    the most the symbol may lose in a broker day, realized (R33)
-- NULL is "none from this symbol": the account's own limit applies (the smaller of the two when both are set), and a symbol
-- with no day cap is judged by the account's day rules alone. 1 to 10,000 each; a trade's risk is never above the day's cap.
--
-- No row is seeded (C14: no symbol and no percentage of his in core): every existing row reads NULL and nothing changes until
-- he types. Written only by their own UPDATE (`server/repository/instrument-frames.ts`, `setRiskFrame`), which names these two
-- columns and never `updated_at` — that column is the definition's evidence (`instrument_confirmation_history` copies it as
-- "when it agreed", `server/repository/instruments.ts`), and a frame is not a definition. The one INSERT
-- (`define-instrument.ts`) carries them, so a restore keeps them; every other definition is written by `definitionRow` with
-- none, and the simulator's twin copies none.
--
-- ADDITIVE: no row moves, no table is rebuilt, no index or trigger. The cross-column CHECK sits on the second column (the
-- first ALTER runs before it exists); SQLite runs a CHECK on an UPDATE that names any column it reads, so setting either
-- column alone past the other is refused too (0020's form, held by `sqlite-add-column-check.integration.test.ts`). An
-- account's delete takes its instrument rows, and the frame with them (0027). Applied to his journal only by
-- `pnpm db:migrate` (his release runs it), which takes a full image of the database first (D-261b, D-294).
--
-- INTEGER affinity: '50', 50.0 and ' 70' are stored as the integer and pass (0093's note); 1.5, 'abc', 0 and 10001 never do.
-- The app's own writes are Zod integers.

ALTER TABLE instruments ADD COLUMN risk_per_trade_bp INTEGER DEFAULT NULL
  CONSTRAINT instrument_risk_per_trade_bp_in_range
  CHECK ( risk_per_trade_bp IS NULL OR (typeof(risk_per_trade_bp) = 'integer' AND risk_per_trade_bp BETWEEN 1 AND 10000) );

ALTER TABLE instruments ADD COLUMN day_loss_max_bp INTEGER DEFAULT NULL
  CONSTRAINT instrument_day_loss_max_bp_in_range
  CHECK ( day_loss_max_bp IS NULL OR (typeof(day_loss_max_bp) = 'integer' AND day_loss_max_bp BETWEEN 1 AND 10000) )
  CONSTRAINT instrument_trade_risk_within_day_cap
  CHECK ( day_loss_max_bp IS NULL OR risk_per_trade_bp IS NULL OR risk_per_trade_bp <= day_loss_max_bp );
