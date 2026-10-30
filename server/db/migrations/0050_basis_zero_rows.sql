-- 0050 — the guard's rows of 2026-10-30 on Alpari 53238766 that were measured on a day-start balance of 0, deleted
-- (TERM-1 item 00; the owner's ruling of 2026-10-30, D-829, D-830).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. Until D-829, an account first funded today derived its day-start balance as 0: the funding deposit is one of
-- today's balance rows. 53238766 was funded at 13:30 broker on 2026-10-30, so R4, R9, R11, R15, R27, R28 and R30 fired
-- "over" limits of 0.00 — R30 a daily-drawdown BREACH that never happened, which the challenge tracker would have
-- carried until the account was archived — and its one pyramid leg was sized with no room. None of them measured
-- anything. He chose deletion over reading past them in eight readers (D-830 says why that was right here, and when it
-- never is).
--
-- WHAT CHANGES, AND NOTHING ELSE. Exactly the rows `server/db/basis-zero.ts` names, and what hangs off them:
--   alert_events     that login, broker days up to 2026-10-30, one of the seven rules, its own basis figure = 0;
--                    R25 on the same test (base_risk_minor); and R18, the day's summary, whole — it counts the false
--                    rows and is frozen when written; the guard writes it again with the true count on its first tick
--                    of the next broker day (his ruling, 2026-10-30, data-integrity-reviewer M1 and M2)
--   alert_pushes, telegram_sends, telegram_skips     of those alerts (their CASCADE, said out loud: the foreign keys
--                    are suspended while a migration runs, so nothing is deleted that is not named here)
--   pyramid_legs     that login, those days, room 0 and nothing allowed
-- No card is touched: the two connection-test trades and their results stay. No table is rebuilt, no column added.
-- `pnpm db:migrate` writes every one of these rows to `0050-deleted-rows.json` beside the pre-migration image FIRST,
-- and prints its name (D-261b). A journal with no such account loses nothing.

CREATE TEMP TABLE basis_zero_alerts AS
  SELECT e.id FROM alert_events e JOIN accounts a ON a.id = e.account_id
   WHERE a.mt5_account_number = 53238766 AND e.broker_day <= '2026-10-30' AND (
            (e.rule = 'R4'           AND json_extract(e.measured, '$.limit_minor') = 0)
         OR (e.rule IN ('R9', 'R11') AND json_extract(e.measured, '$.budget_minor') = 0)
         OR (e.rule = 'R15'          AND json_extract(e.measured, '$.balance_at_day_start_minor') = 0)
         OR (e.rule IN ('R27', 'R28') AND json_extract(e.measured, '$.basis_minor') = 0)
         OR (e.rule = 'R30'          AND json_extract(e.measured, '$.base_minor') = 0)
         OR (e.rule = 'R25'          AND json_extract(e.measured, '$.base_risk_minor') = 0)
         OR  e.rule = 'R18'
       );

DELETE FROM alert_pushes   WHERE alert_id IN (SELECT id FROM basis_zero_alerts);
DELETE FROM telegram_sends WHERE alert_id IN (SELECT id FROM basis_zero_alerts);
DELETE FROM telegram_skips WHERE alert_id IN (SELECT id FROM basis_zero_alerts);
DELETE FROM alert_events   WHERE id       IN (SELECT id FROM basis_zero_alerts);
DROP TABLE basis_zero_alerts;

DELETE FROM pyramid_legs
 WHERE account_id IN (SELECT id FROM accounts WHERE mt5_account_number = 53238766)
   AND broker_day <= '2026-10-30' AND room_before_minor = 0 AND allowed_risk_minor = 0;
