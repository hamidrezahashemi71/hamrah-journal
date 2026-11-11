-- 0065 — «نمایش روی چارت»: which of his #plans «Hamrah Prep» draws on the MetaTrader chart (PLAN-LINES-1; the owner's
-- brief of 2026-11-10, D-961).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. He wants a plan's entry, stop and target as lines on the chart, from inside the journal, with no new EA or
-- indicator. The journal writes `prep\plans_<login>_<SYMBOL>.csv` from the open plans he marked, and the indicator he
-- already runs draws them (D-960, D-962). The mark is his choice per plan and must survive a reload — a column.
--
-- WHAT CHANGES, AND ONLY THIS: one column on `cards`, 0 on every existing row. An added column, so no rebuild (D-227,
-- D-232): `show_on_chart` is 0 or 1, and 1 only on a #plan — the CHECK naming `kind` is the shape of 0051's, held by
-- `sqlite-add-column-check.integration.test.ts`.
--
-- Presentation, as ★ is (0036): not a card edit — `updated_at` does not move, no revision is written, never in a
-- patch — and not in day.md, the analytics views or any export: it says what the chart shows, not what happened.
-- Whether a marked plan is drawn is derived every time (open = `listOpenPlans`): a withdrawn, missed, closed or filled
-- plan keeps its mark and draws nothing, so putting a withdrawn plan back draws it again.
--
-- Applied to his journal only by `pnpm db:migrate`, which takes a full image of the database first (D-261b, D-294).

ALTER TABLE cards ADD COLUMN show_on_chart INTEGER NOT NULL DEFAULT 0
  CONSTRAINT show_on_chart_is_a_flag
  CHECK ( show_on_chart IN (0, 1) )
  CONSTRAINT show_on_chart_only_on_a_plan
  CHECK ( show_on_chart = 0 OR kind = 'PLAN' );
