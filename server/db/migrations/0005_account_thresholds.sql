-- 0005 — the two lines an account draws for a position: the most it may risk, the least R:R it takes.
--
-- `PROMPT_DAY11E.md` Part B3, as ruled by the owner on 11e (D-138):
--
--   risk_pct_max_bp    basis points of the balance, 100 = 1.00%   NULL = no warning
--   rr_min_hundredths  hundredths of R, 200 = 2.00                NULL = no warning
--
-- Per account, not global: a prop account's rules are not a demo account's. The R:R column is in
-- hundredths — not the brief's `rr_min_bp` — because `plannedRrHundredths` computes and shows R:R in
-- hundredths, and a threshold in a second unit would put a ×100 inside every comparison.
--
-- Nothing derived is stored. The warning is a function of the row and these two numbers (D-003).
--
-- `ALTER TABLE … ADD COLUMN` only: no rebuild, no DROP TABLE, so none of the cascade hazard in
-- ARCHITECTURE.md §3. A column CHECK is allowed in ADD COLUMN and SQLite tests it against existing
-- rows — verified on 3.53.4 before this file existed.
--
-- The UPDATE seeds every account that exists when this runs — on the real journal, his one account —
-- with his own written rules, 1.00% and 2R. Accounts created afterwards start with no thresholds.
--
-- Written with `pnpm dev` confirmed stopped — nothing listening on 8787, 5173 or 8799 — because on this
-- machine saving a .sql file runs it against the real journal (D-089).

ALTER TABLE accounts ADD COLUMN risk_pct_max_bp INTEGER
  CHECK (risk_pct_max_bp IS NULL OR risk_pct_max_bp BETWEEN 1 AND 10000);

ALTER TABLE accounts ADD COLUMN rr_min_hundredths INTEGER
  CHECK (rr_min_hundredths IS NULL OR rr_min_hundredths > 0);

UPDATE accounts SET risk_pct_max_bp = 100, rr_min_hundredths = 200;
