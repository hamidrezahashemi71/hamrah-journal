-- 0081 — which of a #plan's lines the chart draws: its entry, its stop, its target, each on its own (UX-11 item 3; his
-- brief of 2026-11-19 12:27; D-1067, D-1068).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. «پنل پلن‌ها» gains three switches per plan — entry · stop · target — so he can leave, say, only the target on his
-- MetaTrader chart; the card's chart icon then reads on, partly or off. `cards.show_on_chart` (0065) stays the plan's
-- one switch — his icon, a new plan's first save (item 28, D-1051), the executor following its order (item 2, D-1031) —
-- and this table says which of its lines that switch draws. The plans file (`server/plan-lines/pass.ts`) omits a line
-- switched off; the indicator draws each row on its own and takes a row that left the file off the chart, so it is
-- unchanged.
--
-- WHAT CHANGES, AND ONLY THIS: one new table. No table is rebuilt; no row changes; nothing is back-filled — a plan with
-- no row draws every line it has, as every plan did before.
--
-- ## `plan_chart_lines` — one row per plan whose lines differ from their defaults
--
--   card_id      the plan, and the row's identity
--   show_entry   1 = its entry line is drawn while the plan is on the chart (the default)
--   show_stop    1 = its stop line …
--   show_target  1 = its target line …
--   set_at       his last press, UTC
--
-- **No row = every line at its default** (all three on). A row is written only by his press (`setChartLines`), in one
-- transaction with the plan's switch, always the same three statements: the switch; the three flags (a press that leaves
-- none of the plan's lines on turns the plan off and puts the flags back to on); and the row deleted when every flag is
-- back at its default — so one state has one row, or none. **Never all three off** (`chart_lines_one_price_line_on`):
-- "no line drawn" is the plan off the chart, `show_on_chart = 0`.
--
-- **Widened, never doubled** (D-1047 amended by D-1068): PLAN-CANCEL-1B's two level lines become two more columns here
-- by ADD COLUMN — `show_cancel` and `show_invalidation`, INTEGER NOT NULL DEFAULT 0 with their flag CHECKs, off by
-- default — no rebuild; the delete-at-defaults statement gains their two terms; they are never gated on these three.
--
-- No `account_id`: a card never changes account, so the cascade accounts → cards → this row is whole (D-938's
-- `prep_levels`). The kind is the writer's to judge — a check here would need a trigger naming `cards`, which breaks
-- every later rebuild of it (0029 §5, 0078) — and a restore's pre-flight judges the file's. Not a card edit (★'s rule):
-- no revision, no `updated_at`. A plan in the bin keeps its row (a card's delete is a mark, D-218) and comes back with
-- it; a plan or an account destroyed for good takes it (CASCADE). It is none of the counts the account's delete
-- confirmation names — it is part of the plan. In a backup.
--
-- Applied to his journal only by his release (`scripts\release.ps1`, DEPLOY-1), which takes the pre-migration image
-- first (D-261b, D-294).

CREATE TABLE plan_chart_lines (
  card_id TEXT PRIMARY KEY REFERENCES cards(id) ON DELETE CASCADE
  CONSTRAINT chart_lines_card_is_an_id
  CHECK ( typeof(card_id) = 'text' AND length(card_id) = 36 ),

  show_entry INTEGER NOT NULL DEFAULT 1
  CONSTRAINT chart_lines_entry_is_a_flag
  CHECK ( show_entry IN (0, 1) ),

  show_stop INTEGER NOT NULL DEFAULT 1
  CONSTRAINT chart_lines_stop_is_a_flag
  CHECK ( show_stop IN (0, 1) ),

  show_target INTEGER NOT NULL DEFAULT 1
  CONSTRAINT chart_lines_target_is_a_flag
  CHECK ( show_target IN (0, 1) ),

  set_at TEXT NOT NULL
  CONSTRAINT chart_lines_set_at_is_utc
  CHECK ( unixepoch(set_at) IS NOT NULL AND set_at GLOB '*Z' ),

  CONSTRAINT chart_lines_one_price_line_on
  CHECK ( show_entry + show_stop + show_target >= 1 )
);
