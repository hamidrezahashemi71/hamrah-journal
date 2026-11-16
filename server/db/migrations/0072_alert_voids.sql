-- 0072 — alerts proven wrong are VOIDED, kept with their evidence and never counted; and the guard's rows of 2026-11-16
-- on 53270668 measured on a day start of 4.92 are the first (HOTFIX-BASIS-1; the owner's brief and plan-mode rulings
-- of 2026-11-17; D-1007, D-1008).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. 53270668 was first funded on 2026-11-16 with 10,000.00. At 18:04:22 (16:34:22 broker) MetaTrader's balance held
-- a +4.92 close its deal history did not yet, the day's start derived as +4.92, and R1 (limit 0.15) and R30 (limit 0.25)
-- fired at level 3; the deals cache kept that read until its key changed at 18:28:45, when R30 measured `ok` on the true
-- 1,000,000. R2 then fired on every later opening, and the R30 row has carried «حساب نقض شده» on his account since.
-- They measured nothing. His ruling: NOTHING IS DELETED — D-830 deleted the like of them; these are voided instead, and
-- every reader that counts alerts leaves a voided one out (D-1008 names them; `alert-voids-honoured.test.ts` holds it).
--
-- WHAT CHANGES, AND NOTHING ELSE.
--   alert_voids      one row per voided alert: which, by which decision, why, the evidence, and when. Its key is the
--                    alert's id; it goes with the alert (CASCADE), so with the account. No row of alert_events is
--                    touched: a voided alert keeps `alert_fires_once` occupied, which is why a void is only ever written
--                    for a broker day that has ended — the guard never meets one in its own memory (`tick.ts` reads the
--                    raw rows: its step numbers and its dedupe stay whole). No route writes a void; this migration and a
--                    restore of an older backup (`restore-guard.ts`) are its only writers.
--   the voids        by the predicate `server/db/alert-voids-0072.ts` mirrors (one rule — a parity test runs both), on
--                    login 53270668 and broker day 2026-11-16 only, inside the window its own rows bound:
--                      from  the first R1 row measured on a day start of 492
--                      to    the first R30 row after it measured on 1,000,000 (the read caught up; R30 writes on change)
--                    · every row in [from, to) of a rule that sizes from the day's start — R1, R4, R9, R11, R13, R13a,
--                      R13b, R15, R25, R27, R28, R30 — and, for those whose row names that start (R1 and R15
--                      `balance_at_day_start_minor`, R27 and R28 `basis_minor`, R30 `base_minor`), only on 492;
--                    · every R2 of the day, once every R1 step-100 row of the day is voided — R2 reads nothing else;
--                    · the day's R18, which counts the voided rows with the rest: the 16th then has no summary line.
--                    Without both anchors, nothing is voided. `pnpm db:migrate` prints each row first (his Q1).

CREATE TABLE alert_voids (
  alert_id TEXT NOT NULL PRIMARY KEY REFERENCES alert_events(id) ON DELETE CASCADE,

  decision TEXT NOT NULL
  CONSTRAINT alert_void_names_a_decision
  CHECK ( decision GLOB 'D-[0-9]*' AND substr(decision, 3) NOT GLOB '*[^0-9]*' AND length(decision) <= 8 ),

  reason TEXT NOT NULL
  CONSTRAINT alert_void_says_why
  CHECK ( length(trim(reason)) > 0 AND length(reason) <= 500 ),

  evidence TEXT NOT NULL
  CONSTRAINT alert_void_evidence_is_a_json_object
  CHECK ( json_valid(evidence) AND json_type(evidence) = 'object' ),

  voided_at TEXT NOT NULL
  CONSTRAINT alert_void_voided_at_is_an_instant
  CHECK ( unixepoch(voided_at) IS NOT NULL
      AND (voided_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR voided_at GLOB '*Z') )
);

CREATE TEMP TABLE void_window AS
  SELECT s.account_id AS account_id, s.broker_time AS from_time,
         (SELECT MIN(r.broker_time) FROM alert_events r
           WHERE r.account_id = s.account_id AND r.broker_day = '2026-11-16' AND r.rule = 'R30' AND r.subject = ''
             AND json_extract(r.measured, '$.base_minor') = 1000000 AND r.broker_time > s.broker_time) AS to_time
    FROM alert_events s JOIN accounts a ON a.id = s.account_id
   WHERE a.mt5_account_number = 53270668 AND s.broker_day = '2026-11-16' AND s.rule = 'R1'
     AND json_extract(s.measured, '$.balance_at_day_start_minor') = 492
     AND s.broker_time = (SELECT MIN(f.broker_time) FROM alert_events f
                           WHERE f.account_id = s.account_id AND f.broker_day = '2026-11-16' AND f.rule = 'R1'
                             AND json_extract(f.measured, '$.balance_at_day_start_minor') = 492)
   GROUP BY s.account_id;

DELETE FROM void_window WHERE to_time IS NULL;

INSERT INTO alert_voids (alert_id, decision, reason, evidence, voided_at)
  SELECT e.id, 'D-1008',
         'Measured on a day start of 4.92: MetaTrader''s balance held a close its deal history did not yet, and the guard kept that read until its key changed (HOTFIX-BASIS-1).',
         json_object('false_base_minor', 492, 'true_base_minor', 1000000, 'from', w.from_time, 'to', w.to_time, 'why', 'sized-from-the-start'),
         strftime('%Y-%m-%dT%H:%M:%S+00:00', 'now')
    FROM alert_events e JOIN void_window w ON w.account_id = e.account_id
   WHERE e.broker_day = '2026-11-16' AND e.broker_time >= w.from_time AND e.broker_time < w.to_time
     AND e.rule IN ('R1', 'R4', 'R9', 'R11', 'R13', 'R13a', 'R13b', 'R15', 'R25', 'R27', 'R28', 'R30')
     AND CASE
           WHEN e.rule IN ('R1', 'R15') THEN json_extract(e.measured, '$.balance_at_day_start_minor') = 492
           WHEN e.rule IN ('R27', 'R28') THEN json_extract(e.measured, '$.basis_minor') = 492
           WHEN e.rule = 'R30' THEN json_extract(e.measured, '$.base_minor') = 492
           ELSE 1
         END;

INSERT INTO alert_voids (alert_id, decision, reason, evidence, voided_at)
  SELECT e.id, 'D-1008',
         'Judged against the day''s R1 limit, which is itself voided (HOTFIX-BASIS-1).',
         json_object('false_base_minor', 492, 'true_base_minor', 1000000, 'from', w.from_time, 'to', w.to_time, 'why', 'after-a-voided-limit'),
         strftime('%Y-%m-%dT%H:%M:%S+00:00', 'now')
    FROM alert_events e JOIN void_window w ON w.account_id = e.account_id
   WHERE e.broker_day = '2026-11-16' AND e.rule = 'R2'
     AND EXISTS (SELECT 1 FROM alert_voids v JOIN alert_events r ON r.id = v.alert_id
                  WHERE r.account_id = e.account_id AND r.broker_day = e.broker_day AND r.rule = 'R1' AND r.step = 100)
     AND NOT EXISTS (SELECT 1 FROM alert_events r
                      WHERE r.account_id = e.account_id AND r.broker_day = e.broker_day AND r.rule = 'R1' AND r.step = 100
                        AND NOT EXISTS (SELECT 1 FROM alert_voids v WHERE v.alert_id = r.id));

INSERT INTO alert_voids (alert_id, decision, reason, evidence, voided_at)
  SELECT e.id, 'D-1008',
         'The day''s summary counts the voided rows with the rest (HOTFIX-BASIS-1).',
         json_object('false_base_minor', 492, 'true_base_minor', 1000000, 'from', w.from_time, 'to', w.to_time, 'why', 'counts-the-voided'),
         strftime('%Y-%m-%dT%H:%M:%S+00:00', 'now')
    FROM alert_events e JOIN void_window w ON w.account_id = e.account_id
   WHERE e.broker_day = '2026-11-16' AND e.rule = 'R18'
     AND EXISTS (SELECT 1 FROM alert_voids v JOIN alert_events r ON r.id = v.alert_id
                  WHERE r.account_id = e.account_id AND r.broker_day = e.broker_day);

DROP TABLE void_window;
