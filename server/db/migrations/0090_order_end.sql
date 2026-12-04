-- 0090 — ORDER-END-1 part 2: the account's third voice — an order of a plan that ends WITHOUT a fill is told (his ruling of
-- 2026-11-26 14:49: "ON by default; its own speaker in Settings → the account → «اعلان‌ها» beside the fill's"; D-1138).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY HERE. The window must come while the journal's page is closed or behind MetaTrader, so the browser cannot keep its
-- switch; it is the account's (C1), like 0084's two voices beside it on this row. `fill_sound` means a fill: his ruling gives
-- the end "its own speaker".
--
-- WHAT CHANGES, AND ONLY THIS: one added column with a constant default — no row is moved or rewritten, no rebuild (D-227,
-- D-232); its CHECK is 0084's switch pattern (`typeof(x) = 'integer' AND x IN (0, 1)`), naming only its own column. The
-- column's INTEGER affinity turns '1', '1.0' and ' 1' into the integer 1 before the CHECK runs, so those land as 1; 2, -1,
-- 0.5, 'on' and a blob are refused, and NULL by NOT NULL.
--
--   account_guard_settings.order_end_sound  1: an order of a plan that ends unfilled — by its price condition, its time, the
--                                           day's gate, the journal's cancel; never his own cancel — raises one window with
--                                           its own soft sound, and one toast on the day's page. Default 1: ON, by his
--                                           ruling.
--
-- Written only by `saveVoice` (`server/repository/guard-settings.ts`), one column per press; no form's save names it. An
-- account with no row reads `VOICE_DEFAULTS` (a test holds it equal to this DEFAULT); a backup from before 0090 restores as
-- this leaves a row (`voiceRowFields`). No new table, trigger or index; an account's delete cascades as today and no delete
-- dialog's count changes.
--
-- Applied to his journal only by `pnpm db:migrate` (his release runs it), which takes a full image of the database
-- first (D-261b, D-294).

ALTER TABLE account_guard_settings ADD COLUMN order_end_sound INTEGER NOT NULL DEFAULT 1
  CONSTRAINT guard_order_end_sound_is_a_switch
  CHECK ( typeof(order_end_sound) = 'integer' AND order_end_sound IN (0, 1) );
