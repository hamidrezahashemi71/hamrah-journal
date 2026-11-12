-- 0068 — a prep-born #plan's trigger, a #plan's 1R target, and the prep run's 09:30 close (UX-8 group A; the owner's
-- plan-mode rulings of 2026-11-12: A2 yes with a 15-s undo, A3 its own SQL-checked column, A4 the close from the
-- indicator; D-978, D-979).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. (A2) A #plan made from a prep level opens with no figures and its trigger still to come: «ارسال» must stay
-- locked until he says the trigger fired, by one press that stamps the minute — `triggered_at`. (A3) The plan form
-- fills the target with the 1R price (2·entry − stop) and keeps it following entry and stop until he types his own; the
-- statistics must tell such a target from a typed one — `target_rule = 'AUTO_1R'`. (A4) A prep level's grade depends on
-- which side of the 09:30 close it stands; the indicator now writes that close and the journal keeps it beside the run.
--
-- WHAT CHANGES, AND ONLY THIS: four added columns, NULL on every existing row, and one trigger. Added columns, so no
-- rebuild (D-227, D-232); the CHECKs naming `kind` are the shape of 0051's and 0065's, held by
-- `sqlite-add-column-check.integration.test.ts`. No existing plan requires a trigger: a plan made before 0068 never waits.
--
--   cards.trigger_required 1 on a #plan made from a prep level, NULL on every other card. WRITTEN ONCE, at the plan's
--                          create, and only when the create names a prep run's card (`plan-trigger.ts`) — never derived
--                          from `analysis_card_id`, which a patch, a detach, a purge or the 90-minute auto-link can move
--                          (data-integrity-reviewer, M1/M2). A trigger refuses any later change; a restore inserts.
--   cards.triggered_at     when he pressed «تریگر زد», in UTC (`…Z`) — `missed_at`'s shape (0043), and only where the
--                          plan requires it. Whether a plan still waits is derived from the two (D-003). Not a card
--                          edit, as ★ is not: `updated_at` does not move, no revision is written, and the create, the
--                          patch and the repository's UPDATE leave it out — `plan-trigger.ts` is its one writer, and its
--                          undo is refused once a request for the plan reached the EA.
--   (A CHECK passes when its expression is NULL, so these compare with IS where a column may be NULL.)
--   cards.target_rule      'AUTO_1R' when the target is the form's 1R price and nothing he typed. Only on a #plan, and
--                          the schema itself holds the arithmetic: entry and stop present, the stop on the losing side
--                          of the plan's direction, and target = 2·entry − stop exactly. Any write that leaves the
--                          target off 1R must clear it in the same statement — the repository does; this is the last line.
--   prep_runs.close_last_scaled  the 09:30 close the indicator froze its window on, scaled as the run's prices; NULL for
--                          a run imported from a file written before the indicator wrote it (its grade stays the call's).
--
-- A LATER REBUILD OF `cards` (as 0030 and 0057 did) must carry these four columns with their CHECKs AND recreate
-- `trigger_required_is_written_once` — a rebuild drops a table's triggers (data-integrity-reviewer, UX-8 N2).
--
-- Applied to his journal only by `pnpm db:migrate` (his release runs it), which takes a full image of the database
-- first (D-261b, D-294).

ALTER TABLE cards ADD COLUMN trigger_required INTEGER DEFAULT NULL
  CONSTRAINT trigger_required_is_one
  CHECK ( trigger_required IS NULL OR trigger_required = 1 )
  CONSTRAINT trigger_required_only_on_a_plan
  CHECK ( trigger_required IS NULL OR kind = 'PLAN' );

ALTER TABLE cards ADD COLUMN triggered_at TEXT DEFAULT NULL
  CONSTRAINT triggered_only_where_required
  CHECK ( triggered_at IS NULL OR trigger_required IS 1 )
  CONSTRAINT triggered_at_is_utc
  CHECK ( triggered_at IS NULL OR (unixepoch(triggered_at) IS NOT NULL AND triggered_at GLOB '*Z') );

CREATE TRIGGER trigger_required_is_written_once
BEFORE UPDATE OF trigger_required ON cards
WHEN NEW.trigger_required IS NOT OLD.trigger_required
BEGIN
  SELECT RAISE(ABORT, 'cards.trigger_required is written once: a plan made from a prep level stays one (D-978)');
END;

ALTER TABLE cards ADD COLUMN target_rule TEXT DEFAULT NULL
  CONSTRAINT target_rule_is_known
  CHECK ( target_rule IS NULL OR target_rule = 'AUTO_1R' )
  CONSTRAINT target_rule_only_on_a_plan
  CHECK ( target_rule IS NULL OR kind = 'PLAN' )
  CONSTRAINT auto_1r_target_is_one_r
  CHECK ( target_rule IS NULL OR (
        entry_price_scaled IS NOT NULL AND stop_price_scaled IS NOT NULL AND target_price_scaled IS NOT NULL
    AND ( (direction IS 'LONG' AND stop_price_scaled < entry_price_scaled)
       OR (direction IS 'SHORT' AND stop_price_scaled > entry_price_scaled) )
    AND target_price_scaled = 2 * entry_price_scaled - stop_price_scaled ) );

ALTER TABLE prep_runs ADD COLUMN close_last_scaled INTEGER DEFAULT NULL
  CONSTRAINT prep_run_close_is_a_price
  CHECK ( close_last_scaled IS NULL OR (typeof(close_last_scaled) = 'integer' AND close_last_scaled > 0) );
