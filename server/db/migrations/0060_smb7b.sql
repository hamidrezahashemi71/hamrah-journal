-- 0060 — Holden's five context questions, answered once after a #trade opens, frozen on the trade (SMB7-B; the owner's
-- SMB7 ruling 5b of 2026-11-02 and his plan-mode rulings of 2026-11-04, D-935).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. Mistake #4 of Jeff Holden's seven is trading every setup the same whatever the market around it. The journal
-- now asks him five questions — a fresh move or a stretched one, volume, institutions, a catalyst, strength — AFTER a
-- #trade opens, deliberately never on the #plan («تلخی رعایت نکردنشان باید در یادم بماند»): what he entered without
-- checking should stay with him. His answers are kept once and never again, so a later STATS-1 bucket reads what he
-- answered at the time, never a corrected memory. «نمی‌دانم» is an answer; «رد کردن» is stored as SKIPPED.
--
-- WHAT CHANGES, AND NOTHING ELSE. One new table and its trigger. No table is rebuilt, no row is changed or deleted, and
-- `cards` gains no column: a card's save appends a revision and, on an open #trade, files a #live (D-911) — the answers
-- are neither his edit of the trade nor a moment of it. A trade from before 0060 has no row — it is never back-filled,
-- and every reader says "never asked". Applied to his journal only by `pnpm db:migrate` (D-294), which takes the
-- pre-migration image first (D-261b).
--
-- ## `trade_context_answers` — one row per #trade, written once
--
--   card_id        the trade, and the row's identity: one set of answers per trade
--   account_id     its account (C1), for the cascade and the backup's own check
--   fresh_move     «روز دومِ یک حرکت با محرک تازه است — نه روز هفتمِ یک رالی کش‌آمده؟»
--   volume         «حجم معاملات در حال باز شدن است؟»
--   institutions   «حضور پول نهادی در حال بیشتر شدن است؟»
--   catalyst       «پرایس‌اکشن پشتوانهٔ یک محرک معنادار دارد؟»
--   strength       «حرکت فعلی نشانهٔ قدرت دارد — نه خستگی؟»
--                  each YES · NO · UNKNOWN («نمی‌دانم»), or SKIPPED; «بله» is the healthy side of every one (his R2).
--                  A skip skips the rest, so SKIPPED is a suffix — held by the shared schema the route and a restore
--                  both use (`shared/schemas/trade-context.ts`), not here (scope-warden)
--   answered_at    when he gave the fifth answer, or pressed «رد کردن»
--
-- Which card may hold a row — a #trade, by the registry's `contextAsk` — is the route's and the restore's to hold: a
-- check here would need a trigger naming `cards`, which breaks every later rebuild of it (0029 §5). It goes with its card
-- and its account (CASCADE) and is none of the counts the account's delete confirmation names — it is part of the card,
-- as a breakout snapshot is (0054); a card's delete is a mark (D-218), so the row stays for its restore. In a backup.
--
-- **Frozen, in the schema**: the trigger below refuses every UPDATE; the one writer inserts once (`ON CONFLICT DO
-- NOTHING`, a second submit is a 409), and `server/repository/trade-context-frozen.test.ts` holds that no file updates or deletes
-- the table. No DELETE trigger, so the cascades pass.

CREATE TABLE trade_context_answers (
  card_id TEXT PRIMARY KEY REFERENCES cards(id) ON DELETE CASCADE
  CONSTRAINT trade_context_card_is_an_id
  CHECK ( typeof(card_id) = 'text' AND length(card_id) = 36 ),

  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE
  CONSTRAINT trade_context_account_is_an_id
  CHECK ( typeof(account_id) = 'text' AND length(account_id) = 36 ),

  fresh_move TEXT NOT NULL
  CONSTRAINT trade_context_fresh_move_is_a_value
  CHECK ( fresh_move IN ('YES', 'NO', 'UNKNOWN', 'SKIPPED') ),

  volume TEXT NOT NULL
  CONSTRAINT trade_context_volume_is_a_value
  CHECK ( volume IN ('YES', 'NO', 'UNKNOWN', 'SKIPPED') ),

  institutions TEXT NOT NULL
  CONSTRAINT trade_context_institutions_is_a_value
  CHECK ( institutions IN ('YES', 'NO', 'UNKNOWN', 'SKIPPED') ),

  catalyst TEXT NOT NULL
  CONSTRAINT trade_context_catalyst_is_a_value
  CHECK ( catalyst IN ('YES', 'NO', 'UNKNOWN', 'SKIPPED') ),

  strength TEXT NOT NULL
  CONSTRAINT trade_context_strength_is_a_value
  CHECK ( strength IN ('YES', 'NO', 'UNKNOWN', 'SKIPPED') ),

  answered_at TEXT NOT NULL
  CONSTRAINT trade_context_answered_at_is_an_instant
  CHECK ( unixepoch(answered_at) IS NOT NULL AND (answered_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR answered_at GLOB '*Z') )
);

CREATE TRIGGER trade_context_answers_are_frozen
BEFORE UPDATE ON trade_context_answers
BEGIN
  SELECT RAISE(ABORT, 'trade_context_answers is frozen: a trade''s five answers are written once and never changed');
END;
