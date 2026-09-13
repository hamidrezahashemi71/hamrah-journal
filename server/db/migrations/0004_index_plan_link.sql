-- 0004 — the index the open-plans list reads through.
--
-- `listOpenPlans` (server/repository/cards.ts) finds every plan no trade has been recorded from:
--
--   cards AS source LEFT JOIN cards AS recorded ON recorded.from_plan_card_id = source.id
--   WHERE … AND recorded.id IS NULL
--
-- Without an index on `from_plan_card_id` that join probes the whole `cards` table once per plan.
-- 0002 and 0003 did not create one — checked, not assumed — and it was deferred on 11c to land with
-- the query it serves rather than a session ahead of its only caller (SPEC.md §8).
--
-- An index is not a table rebuild: no DROP TABLE, so no implicit DELETE, so none of the cascade
-- hazard in ARCHITECTURE.md §3. It does change the exact index list asserted in
-- migrate.integration.test.ts, which is that assertion doing its job.
--
-- Written with `pnpm dev` confirmed stopped — nothing on 8787, 5173 or 8799 — because on this
-- machine saving a .sql file runs it against the real journal (D-089).

CREATE INDEX idx_cards_from_plan ON cards(from_plan_card_id);
