-- 0084 — DESK-NOTIFY-1: two voices of the account, each its own switch (the owner's note #N-86QQX items 15 and 16; his
-- rulings of 2026-11-23 15:23 and 15:25, and of 2026-11-24; D-1097).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY HERE. Each voice must speak while the journal's page is closed or behind MetaTrader (his ruling), so the browser
-- cannot keep its switch; and it is the account's (C1), like everything in Settings → the account, which is this row.
--
-- WHAT CHANGES, AND ONLY THIS: two added columns with constant defaults — no row is moved or rewritten, no rebuild (D-227,
-- D-232); each CHECK is 0044's `executor_enabled` pattern (`typeof(x) = 'integer' AND x IN (0, 1)`), naming only its own
-- column. The column's INTEGER affinity turns '1', '1.0' and ' 1' into the integer 1 before the CHECK runs, so those land
-- as 1; 2, -1, 0.5, 'on' and a blob are refused, and NULL by NOT NULL.
--
--   account_guard_settings.signal_notice  1: each NEW shadow signal of today raises the journal's desktop window — its
--                                          switch is the signals box's speaker (DESK-NOTIFY-1B). Default 0: OFF, by his
--                                          ruling.
--   account_guard_settings.fill_sound     1: a #trade the journal writes from a plan's fill plays the journal's chime with
--                                          a one-line window — Settings → the account → «اعلان‌ها». Default 1: ON, by his
--                                          ruling.
--
-- Written only by `saveVoice` (`server/repository/guard-settings.ts`), one column per press; no form's save names them, so
-- a form's «ذخیره» can never write a voice back. An account with no row reads `VOICE_DEFAULTS`, these two DEFAULTs (a test
-- holds them equal). No new table, trigger or index; an account's delete cascades as today and no delete dialog's count
-- changes.
--
-- Applied to his journal only by `pnpm db:migrate` (his release runs it), which takes a full image of the database
-- first (D-261b, D-294).

ALTER TABLE account_guard_settings ADD COLUMN signal_notice INTEGER NOT NULL DEFAULT 0
  CONSTRAINT guard_signal_notice_is_a_switch
  CHECK ( typeof(signal_notice) = 'integer' AND signal_notice IN (0, 1) );

ALTER TABLE account_guard_settings ADD COLUMN fill_sound INTEGER NOT NULL DEFAULT 1
  CONSTRAINT guard_fill_sound_is_a_switch
  CHECK ( typeof(fill_sound) = 'integer' AND fill_sound IN (0, 1) );
