-- 0077 — how a plan ends: «منقضی شد» and «بسته شد» beside «کنار گذاشتم» and the broker's own end, and the minutes an
-- unsent plan stays open (UX-11A1 items 1 + 8 and 14; the owner's rulings of 2026-11-19 and his plan-mode answers;
-- D-1028, D-1030).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. A plan ended in three ways: the broker's own order state (BROKER), his «کنار گذاشتم» (WITHDRAWN) — both rows of
-- `plan_closures` — and «از دست رفت» (`cards.missed_at`, 0043). Two more are his now:
--
--   EXPIRED  «منقضی شد» — the plan's time ran out: his press, or the journal's when the plan's order ended by its time
--            and was not sent again within fifteen minutes (UX-11 items 1 and 14(a)). «آمار» and the review can then tell
--            "I decided against it" (WITHDRAWN) from "its time ran out" (EXPIRED).
--   LAPSED   «بسته شد» — the plan closed by itself, by the rule that replaces the morning sweep (item 14): never sent and
--            past its own minute («خروج تا»), its trigger's day, or N minutes after it was written or edited; or sent,
--            and its order cancelled or removed by its price and not sent again within fifteen minutes. He did not
--            decide it, and no order of it expired — so it is neither of the two above.
--
-- Neither carries broker evidence: the `*_iff_broker` CHECKs refuse any, as they refuse it on WITHDRAWN. A plan still
-- has ONE ending (`UNIQUE card_id`); «باز کردن دوباره» lifts WITHDRAWN, EXPIRED and LAPSED alike, never BROKER (the
-- repository's rule, `reopenRefusal`). Which of his presses or the journal closed it is its revision line's `written`
-- (FIELD-1E), as for every closure since 23B-5 — not a column here.
--
-- WHAT CHANGES, AND ONLY THIS:
--
--   1. `plan_closures` rebuilt with `closure_source_is_known` widened to the four. SQLite cannot ALTER a CHECK, so the
--      table is created anew, every row copied as it was, the old one dropped and the new one renamed — this
--      codebase's recipe (0002 … 0057), run by `migrate()` with foreign keys suspended outside the transaction and
--      `foreign_key_check` inside it (`migrate.ts`). Nothing references `plan_closures`, and no trigger or index names
--      it beyond its own PRIMARY KEY and UNIQUE. Every other constraint is 0015's, word for word. The one view naming it
--      is analytics' TEMP `v_plans_enriched`, installed per connection and never stored: a connection holding it cannot
--      run the RENAME (SQLite refuses, the transaction unwinds whole) — no caller of `migrate()` installs it, as for
--      0057's `cards` rebuild (data-integrity-reviewer's note 1).
--
--   2. `account_guard_settings.plan_lapse_minutes` — how long a hand-written plan that was never sent stays open after
--      it was written, last edited or triggered (item 14(b)(ii), his ruling: 60 by default, a setting on the account).
--      Added, so no rebuild: 15 minutes at least (the grace an ended order gets, so a plan is never closed sooner than
--      that), twelve hours at most (a plan is day-scoped, PLAN-SWEEP). Every existing account gets 60.
--
-- `stale_plans` (0044) stays in the table, the backup and the restore — unread from this version on: its rule became
-- this one (item 14(d), his ruling). Dropping it would rebuild a settings table every route reads, for nothing.
--
-- Applied to his journal only by `pnpm db:migrate` (his release runs it), which takes a full image of the database
-- first (D-261b, D-294).

CREATE TABLE plan_closures_new (
  id          TEXT PRIMARY KEY,
  card_id     TEXT NOT NULL UNIQUE REFERENCES cards(id) ON DELETE CASCADE,

  source      TEXT NOT NULL
  CONSTRAINT closure_source_is_known
  CHECK ( source IN ('BROKER','WITHDRAWN','EXPIRED','LAPSED') ),

  order_ticket TEXT
  CONSTRAINT order_ticket_iff_broker
  CHECK ( (source = 'BROKER') = (order_ticket IS NOT NULL) )
  CONSTRAINT order_ticket_is_an_order
  CHECK ( order_ticket IS NULL OR (
          order_ticket GLOB 'ORDER:[1-9]*'
      AND substr(order_ticket, instr(order_ticket, ':') + 1) NOT GLOB '*[^0-9]*' ) ),

  order_state TEXT
  CONSTRAINT order_state_iff_broker
  CHECK ( (source = 'BROKER') = (order_state IS NOT NULL) )
  CONSTRAINT order_state_ended_unfilled
  CHECK ( order_state IS NULL OR order_state IN ('CANCELED','EXPIRED','REJECTED') ),

  -- The broker's own stamp of the order's end, verbatim and with no offset — as `cards.mt5_broker_time`.
  broker_time TEXT
  CONSTRAINT broker_time_iff_broker
  CHECK ( (source = 'BROKER') = (broker_time IS NOT NULL) )
  CONSTRAINT closure_broker_time_has_no_offset
  CHECK ( broker_time IS NULL OR
          broker_time GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]' ),

  -- The instant the plan closed, with its offset: the order's end converted, or the moment he — or the journal — closed it.
  closed_at TEXT NOT NULL
  CONSTRAINT closed_at_is_an_instant
  CHECK ( unixepoch(closed_at) IS NOT NULL
      AND (closed_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR closed_at GLOB '*Z') ),

  created_at TEXT NOT NULL
  CONSTRAINT closure_created_at_is_an_instant
  CHECK ( unixepoch(created_at) IS NOT NULL
      AND (created_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR created_at GLOB '*Z') )
);

INSERT INTO plan_closures_new (id, card_id, source, order_ticket, order_state, broker_time, closed_at, created_at)
SELECT id, card_id, source, order_ticket, order_state, broker_time, closed_at, created_at FROM plan_closures;

DROP TABLE plan_closures;
ALTER TABLE plan_closures_new RENAME TO plan_closures;

ALTER TABLE account_guard_settings ADD COLUMN plan_lapse_minutes INTEGER NOT NULL DEFAULT 60
  CONSTRAINT plan_lapse_minutes_is_a_span
  CHECK ( typeof(plan_lapse_minutes) = 'integer' AND plan_lapse_minutes BETWEEN 15 AND 720 );
