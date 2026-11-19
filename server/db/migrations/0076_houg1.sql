-- 0076 — «چه چیزی مرا وارد کرد؟», answered once after a position closes, kept on its first leg (HOUG-1 items 1 + 6 as
-- amended by the owner on 2026-11-19; his plan-mode rulings of the same day, D-1024).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. Hougaard's trigger capture: a trade of the main path, a trade never tagged, a trade with no plan, or one whose
-- plan was written within 15 minutes of the fill is asked, in the dialog after its result, what brought him in —
-- boredom, recovering a loss, a missed move, fear of giving back, a long wait, a clear setup. His answer is kept once and
-- never again, so a later «آمار» reads what he said at the result, never a corrected memory. The dialog's two other
-- questions are kept where they already live: «حالت الان؟» as a `day_moods` row (0038), «طبق پلن؟» as the trade's own
-- `plan_adherence` (0023) — so this is the one new fact.
--
-- WHAT CHANGES, AND NOTHING ELSE. One new table and its trigger. No table is rebuilt, no row is changed or deleted, and
-- `cards` gains no column: a card's save appends a revision and, on an open #trade, files a #live (D-911) — the answer
-- is neither his edit of the trade nor a moment of it. A trade from before 0076 has no row — never back-filled, and every
-- reader says "not answered". Applied to his journal only by his release (`scripts\release.ps1`, DEPLOY-1), which takes
-- the pre-migration image first (D-261b).
--
-- ## `entry_triggers` — one row per position, on its first leg, written once
--
--   card_id        the position's first leg (`shared/after-result/closing.ts`), and the row's identity
--   account_id     its account (C1), for the cascade and the backup's own check
--   entry_trigger  BOREDOM · RECOVER_LOSS · MISSED_MOVE · FEAR_GIVING_BACK · LONG_WAIT · CLEAR_SETUP
--                  (`shared/schemas/entry-trigger.ts`; the dialog's keys 1–6 in this order)
--   answered_at    when he pressed it, with his offset
--
-- Which card may hold a row — a kind another kind settles (the #trade), that MetaTrader holds — is the route's and the
-- restore's to hold (`shared/after-result/asks.ts`, `backup-houg1.ts`): a check here would need a trigger naming `cards`,
-- which breaks every later rebuild of it (0029 §5). It goes with its card and its account (CASCADE) and is none of the
-- counts the account's delete confirmation names — it is part of the card, as 0060's answers are; a card's delete is a
-- mark (D-218), so the row stays for its restore. In a backup.
--
-- **Frozen, in the schema**: the trigger below refuses every UPDATE; the one writer inserts once (`ON CONFLICT DO
-- NOTHING`, a second press is a 409), and `server/repository/trade-context-frozen.test.ts` holds that no file updates or
-- deletes the table. No DELETE trigger, so the cascades pass.

CREATE TABLE entry_triggers (
  card_id TEXT PRIMARY KEY REFERENCES cards(id) ON DELETE CASCADE
  CONSTRAINT entry_trigger_card_is_an_id
  CHECK ( typeof(card_id) = 'text' AND length(card_id) = 36 ),

  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE
  CONSTRAINT entry_trigger_account_is_an_id
  CHECK ( typeof(account_id) = 'text' AND length(account_id) = 36 ),

  entry_trigger TEXT NOT NULL
  CONSTRAINT entry_trigger_is_a_value
  CHECK ( entry_trigger IN ('BOREDOM', 'RECOVER_LOSS', 'MISSED_MOVE', 'FEAR_GIVING_BACK', 'LONG_WAIT', 'CLEAR_SETUP') ),

  answered_at TEXT NOT NULL
  CONSTRAINT entry_trigger_answered_at_is_an_instant
  CHECK ( unixepoch(answered_at) IS NOT NULL AND (answered_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR answered_at GLOB '*Z') )
);

CREATE TRIGGER entry_triggers_are_frozen
BEFORE UPDATE ON entry_triggers
BEGIN
  SELECT RAISE(ABORT, 'entry_triggers is frozen: what brought him in is written once and never changed');
END;
