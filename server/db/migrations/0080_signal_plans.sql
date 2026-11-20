-- 0080 — a #plan made from a shadow signal, and the signal it was made from (UX-11 item 29; his brief of 2026-11-20
-- 16:36; D-1052).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. «سیگنال‌های امروز (سایه)» gains one press per row that opens the ordinary plan form filled from the signal (side,
-- E1 as the entry, SL, TP, the symbol); he saves it as any plan. The plan must keep where it came from — so «آمار» can
-- later set the plans made from shadow signals beside the signals he let pass — and the row must say a plan was made and
-- offer no second. Neither the signal (append-only, SHADOW for ever: D-388, `shadow-only.test.ts`) nor the plan's
-- `plan_sources` (a bar pack's derivation, every key required) can carry it, so a link table does, as
-- `signal_reconciliations` (0056) links a signal to the trade it matched.
--
-- WHAT CHANGES, AND ONLY THIS: one new table. No table is rebuilt; no row changes; nothing is back-filled.
--
-- ## `signal_plans` — one row per plan made from a signal
--
--   signal_id   the signal, and the row's identity: one plan per signal (the press is not offered twice)
--   card_id     the plan — one signal per plan (UNIQUE)
--   account_id  their account (C1), for the cascade and the backup's own check
--   made_at     the plan's create, UTC
--
-- Written once, by the plan's create (`POST /api/cards` carrying `signal_id`), inside its transaction, by the one writer
-- (`linkSignalPlan`): the signal must be of the plan's own account and not linked yet, and the plan a kind a trade is
-- recorded from. A check of the two accounts here would need a trigger naming `cards`, which breaks every later rebuild
-- of it (0029 §5, 0078); the writer reads both rows, and a restore's pre-flight judges the file's (`sigcIssues`).
-- Never updated, never deleted by the journal: it goes with its signal, its plan or its account (CASCADE). A plan in the
-- bin keeps it (a card's delete is a mark, D-218) and comes back with it; a plan destroyed for good takes it, and the
-- signal can then make a plan again. It is none of the counts the account's delete confirmation names — it is part of
-- the plan. In a backup.
--
-- Applied to his journal only by his release (`scripts\release.ps1`, DEPLOY-1), which takes the pre-migration image
-- first (D-261b, D-294).

CREATE TABLE signal_plans (
  signal_id TEXT PRIMARY KEY REFERENCES signals(id) ON DELETE CASCADE
  CONSTRAINT signal_plan_signal_is_an_id
  CHECK ( typeof(signal_id) = 'text' AND length(signal_id) = 36 ),

  card_id TEXT NOT NULL UNIQUE REFERENCES cards(id) ON DELETE CASCADE
  CONSTRAINT signal_plan_card_is_an_id
  CHECK ( typeof(card_id) = 'text' AND length(card_id) = 36 ),

  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE
  CONSTRAINT signal_plan_account_is_an_id
  CHECK ( typeof(account_id) = 'text' AND length(account_id) = 36 ),

  made_at TEXT NOT NULL
  CONSTRAINT signal_plan_made_at_is_utc
  CHECK ( unixepoch(made_at) IS NOT NULL AND made_at GLOB '*Z' )
);

CREATE INDEX idx_signal_plans_account ON signal_plans (account_id);
