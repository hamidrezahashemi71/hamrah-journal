-- 0006 — the most an account may lose in one day, as a share of the balance that day started from.
--
-- `PROMPT_DAY14.md` §3 and `TRADING_MATH_AUDIT_AND_PLACEMENT.md` §3.1 (D-205):
--
--   daily_loss_max_bp   basis points of the start-of-day balance, 300 = 3.00%   NULL = no warning
--
-- The same shape as 0005's two thresholds, and the same range as `risk_pct_max_bp`: a rule he chose, so it is
-- recorded; the loss it is compared with is derived on every read and stored nowhere (D-003).
--
-- `ALTER TABLE … ADD COLUMN` only: no rebuild, no DROP TABLE, so none of the cascade hazard in ARCHITECTURE.md §3.
-- The deferred `cards` items stay deferred (`DECISIONS_after_11d.md` §2).
--
-- The UPDATE seeds every account that exists when this runs — on the real journal, his one account — with 3.00%,
-- the owner's ruling in 14's planning. Accounts created afterwards start with no limit.
--
-- Written with `pnpm dev` and the logon server confirmed stopped — nothing listening on 8787, 5173 or 8799, and no
-- `node --watch` process — because `main.ts` migrates before it binds the port (D-089).

ALTER TABLE accounts ADD COLUMN daily_loss_max_bp INTEGER
  CHECK (daily_loss_max_bp IS NULL OR daily_loss_max_bp BETWEEN 1 AND 10000);

UPDATE accounts SET daily_loss_max_bp = 300;
