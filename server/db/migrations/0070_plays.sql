-- 0070 — which play a day's prep context pre-fills (PLAY-1A; the owner's plan-mode rulings of 2026-11-13, Q2: "a
-- setup carries the play — no new entity"; D-991).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. A play is a setup's NAME, stable across its versions (PLAY-1, PLAY-2, a candidate such as T-3ID — rows he makes
-- on Settings). His playbook's day context decides the play: a TREND day plays PLAY-1, a RANGE day PLAY-2
-- (MARKET_PREP step 1). The journal already works that out for a plan made from a prep level (`prepPlayOf`), and had
-- nowhere to read which of his setups that play is — so the plan carried it only as words in its body.
--
-- WHAT CHANGES, AND ONLY THIS: one added column on `setups`, NULL on every existing row. Added, so no rebuild (D-227,
-- D-232); the CHECK naming another column is the shape of 0069's, held by `sqlite-add-column-check.integration.test.ts`.
--
--   setups.day_context   TREND or RANGE: the version a prep-born #plan opens with on a day of that context — his mark on
--                        the Settings page. NULL: no mark. "No setup" (the one unnamed row) never carries one. Edited in
--                        place, like the description: it changes nothing a card already says, so it is no new version.
--                        One NAME per context among the versions he still trades is the one writer's rule
--                        (`server/repository/setups.ts`), said in words — not an index, because two versions of one name
--                        may both be marked. Not money; nothing about the balance, P/L or R reads it.
--
-- A LATER REBUILD OF `setups` must carry this column with its CHECKs.
--
-- Applied to his journal only by `pnpm db:migrate` (his release runs it), which takes a full image of the database
-- first (D-261b, D-294).

ALTER TABLE setups ADD COLUMN day_context TEXT DEFAULT NULL
  CONSTRAINT day_context_is_known
  CHECK ( day_context IS NULL OR day_context IN ('TREND', 'RANGE') )
  CONSTRAINT no_setup_has_no_day_context
  CHECK ( day_context IS NULL OR name IS NOT NULL );
