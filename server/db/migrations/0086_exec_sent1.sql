-- 0086 — EXEC-SENT-1: a send MetaTrader answered unclearly can be settled — by the journal reading MetaTrader's own orders, or by
-- his word (his note #N-X4FHS item 4; his ruling of 2026-11-25 14:37 and his answers of 15:48, Q1 = A, Q2 = A; D-1102).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. On 2026-11-24 two sends were answered SEND_FAILED 10031 ("no connection") after MetaTrader had in fact passed them to the
-- broker: one filled a minute later, the other lay 51 minutes in MetaTrader. The ledger keeps such a row REFUSED for ever, so its plan
-- is shut for ever, and the order is outside every journal rule that removes the executor's orders. Settling it rewrites the row's
-- status to what MetaTrader shows — so every reader is right with no change — and keeps on the row the doubt it came from, who
-- settled it and when; and, in a table of their own that is never rewritten, every decision with the read that justified it and what
-- the row held before (data-integrity-reviewer M3: a settlement must lose nothing — not the EA's refusal moment, not its code, not a
-- decision a later read overturned).
--
-- WHAT CHANGES, AND ONLY THIS: three added columns, NULL on every existing row; two triggers on the ledger; one new table with two
-- triggers of its own. No row is moved or rewritten, nothing is back-filled — his two 10031 rows of 2026-11-24 stay exactly as
-- they are, unsettled. Added, so no rebuild (D-227, D-232); each CHECK naming other columns is the shape of 0073's, 0083's and
-- 0085's (`sqlite-add-column-check.integration.test.ts`), each naming only columns added before it; `IS`, not `=`, wherever a NULL
-- operand would let a CHECK pass (0083's BLOCKER). Instants are UTC with `Z`, as 0044's and 0073's.
--
--   executor_orders.doubt       the EA's unclear answer the settlement started from: SEND_FAILED (a code that cannot rule out a
--                               placed order) or DUPLICATE_ID. Set at the first settlement and never changed (trigger). With it,
--                               the row's status is either REFUSED with that same refusal (settled: not placed) or what MetaTrader
--                               showed — PLACED, FILLED, EXPIRED, REMOVED — with the order's ticket and no refusal.
--   executor_orders.settled_by  who made the row's latest decision: JOURNAL (its read of MetaTrader) or OWNER (his press).
--   executor_orders.settled_at  when (UTC). What S7's "a read after the decision" compares.
--
--   executor_settlements        one row per decision, never updated: the order, its number among the order's decisions, who,
--                               what (PLACED · FILLED · EXPIRED · REMOVED · NOT_PLACED), the ticket and position, the order's end
--                               moment on the broker's clock, when it was decided, the read that justified it (the journal's), and
--                               the row's status, refusal, retcode and end moment just before. It goes with its order (CASCADE),
--                               so with its account; a lone delete while its order stands is refused.
--
-- Nothing writes these yet: this migration only lets the ledger hold a settlement (EXEC-SENT-1 session 1, no behaviour change).
--
-- FOR THE NEXT REBUILD OF executor_orders (a 0044 list widened — status, refusal, cancel_reason): the trigger
-- `executor_settlements_go_only_with_their_order` names executor_orders in its body, so the rebuild's RENAME fails with
-- "no such table: main.executor_orders" until that trigger is dropped first and created again after (data-integrity-reviewer,
-- minor 2 on this DDL, probed); and DROP TABLE takes the two ledger triggers below with it, silently, as it does 0078's — the
-- exact trigger list in `plan-room.integration.test.ts` is what notices.
--
-- Applied to his journal only by `pnpm db:migrate` (his release runs it), which takes a full image of the database first
-- (D-261b, D-294).

ALTER TABLE executor_orders ADD COLUMN doubt TEXT DEFAULT NULL
  CONSTRAINT executor_doubt_is_an_unclear_answer
  CHECK ( doubt IS NULL OR (doubt IN ('SEND_FAILED', 'DUPLICATE_ID')
          AND ( (status = 'REFUSED' AND refusal IS doubt)
             OR (status IN ('PLACED', 'FILLED', 'EXPIRED', 'REMOVED') AND refusal IS NULL AND order_ticket IS NOT NULL) )) );

ALTER TABLE executor_orders ADD COLUMN settled_by TEXT DEFAULT NULL
  CONSTRAINT executor_settled_by_goes_with_a_doubt
  CHECK ( (settled_by IS NULL) = (doubt IS NULL) AND (settled_by IS NULL OR settled_by IN ('JOURNAL', 'OWNER')) );

ALTER TABLE executor_orders ADD COLUMN settled_at TEXT DEFAULT NULL
  CONSTRAINT executor_settled_at_is_utc_with_its_decision
  CHECK ( (settled_at IS NULL) = (settled_by IS NULL)
          AND (settled_at IS NULL OR (typeof(settled_at) = 'text' AND settled_at GLOB '????-??-??T??:??:??*Z'
               AND unixepoch(settled_at, 'subsec') IS NOT NULL
               AND unixepoch(settled_at, 'subsec') >= unixepoch(created_at, 'subsec'))) );

CREATE TRIGGER executor_doubt_is_kept
BEFORE UPDATE OF doubt, settled_by ON executor_orders
WHEN OLD.doubt IS NOT NULL AND (NEW.doubt IS NOT OLD.doubt OR NEW.settled_by IS NULL)
BEGIN SELECT RAISE(ABORT, 'a settled doubt keeps its doubt and a settlement'); END;

-- His «در متاتریدر هست», or the journal's find, is never reversed. A REFUSED answer at n >= 2 onto a found row would be
-- refused here, and `applyAck` would throw: no EA 1.02 path writes one (`Recover` runs only at n = 0, `Cancel` answers its
-- target only REMOVED, a cancel's refusal goes on the cancel's own id); an EA version that does must meet the test that pins
-- it (data-integrity-reviewer, minor 3 on this DDL).
CREATE TRIGGER executor_found_is_never_a_doubt_again
BEFORE UPDATE OF status ON executor_orders
WHEN OLD.doubt IS NOT NULL AND OLD.status <> 'REFUSED' AND NEW.status = 'REFUSED'
BEGIN SELECT RAISE(ABORT, 'an order found in MetaTrader is never a doubt again'); END;

CREATE TABLE executor_settlements (
  order_id TEXT NOT NULL REFERENCES executor_orders(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL CONSTRAINT executor_settlement_seq_counts CHECK ( typeof(seq) = 'integer' AND seq >= 1 ),
  decided_by TEXT NOT NULL CONSTRAINT executor_settlement_by_is_known CHECK ( decided_by IN ('JOURNAL', 'OWNER') ),
  verdict TEXT NOT NULL
    CONSTRAINT executor_settlement_verdict_is_known CHECK ( verdict IN ('PLACED', 'FILLED', 'EXPIRED', 'REMOVED', 'NOT_PLACED') ),
  order_ticket TEXT
    CONSTRAINT executor_settlement_ticket_is_an_order
    CHECK ( order_ticket IS NULL OR (order_ticket GLOB 'ORDER:[1-9]*' AND substr(order_ticket, 7) NOT GLOB '*[^0-9]*') ),
  position_ticket TEXT
    CONSTRAINT executor_settlement_position_is_a_position
    CHECK ( position_ticket IS NULL OR (position_ticket GLOB 'POSITION:[1-9]*' AND substr(position_ticket, 10) NOT GLOB '*[^0-9]*') ),
  ended_broker TEXT
    CONSTRAINT executor_settlement_end_is_broker_wall_time
    CHECK ( ended_broker IS NULL OR ended_broker GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]' ),
  decided_at TEXT NOT NULL
    CONSTRAINT executor_settlement_at_is_utc
    CHECK ( decided_at GLOB '????-??-??T??:??:??*Z' AND unixepoch(decided_at, 'subsec') IS NOT NULL ),
  read_at TEXT
    CONSTRAINT executor_settlement_read_is_utc
    CHECK ( read_at IS NULL OR (read_at GLOB '????-??-??T??:??:??*Z' AND unixepoch(read_at, 'subsec') IS NOT NULL
            AND unixepoch(read_at, 'subsec') <= unixepoch(decided_at, 'subsec')) ),
  prior_status TEXT NOT NULL CONSTRAINT executor_settlement_prior_status CHECK ( prior_status IN ('REFUSED', 'PLACED') ),
  prior_refusal TEXT CONSTRAINT executor_settlement_prior_refusal CHECK ( prior_refusal IS NULL OR prior_refusal IN ('SEND_FAILED', 'DUPLICATE_ID') ),
  prior_retcode INTEGER CONSTRAINT executor_settlement_prior_retcode CHECK ( prior_retcode IS NULL OR typeof(prior_retcode) = 'integer' ),
  prior_ended_broker TEXT
    CONSTRAINT executor_settlement_prior_end_is_broker_wall_time
    CHECK ( prior_ended_broker IS NULL OR prior_ended_broker GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]' ),
  PRIMARY KEY (order_id, seq),
  CONSTRAINT executor_settlement_shape CHECK (
    (verdict = 'NOT_PLACED') = (order_ticket IS NULL)                              -- found names its order; not placed names none
    AND (verdict = 'FILLED') = (position_ticket IS NOT NULL)                       -- a fill names its position, nothing else does
    AND ((verdict IN ('FILLED', 'EXPIRED', 'REMOVED')) = (ended_broker IS NOT NULL)) -- an end names its moment
    AND (decided_by = 'OWNER' OR read_at IS NOT NULL)                              -- the journal names the read it judged
    AND (prior_status = 'REFUSED') = (prior_refusal IS NOT NULL)                   -- a doubt's refusal, kept
    AND (prior_status = 'REFUSED' OR verdict IN ('FILLED', 'EXPIRED', 'REMOVED'))  -- an adopted order only ends
    AND (prior_status = 'REFUSED' OR decided_by = 'JOURNAL') )                     -- his word is given on a doubt only
) WITHOUT ROWID;

CREATE TRIGGER executor_settlements_are_never_rewritten
BEFORE UPDATE ON executor_settlements
BEGIN SELECT RAISE(ABORT, 'a decision is kept as it was made'); END;

-- INSERT OR REPLACE would rewrite a decision past both other triggers (a REPLACE's delete fires no trigger while
-- recursive_triggers is off): a second row of the same (order, seq) is refused here, however it is written
-- (data-integrity-reviewer, minor 1 on this DDL, probed).
CREATE TRIGGER executor_settlements_are_never_replaced
BEFORE INSERT ON executor_settlements
WHEN EXISTS (SELECT 1 FROM executor_settlements WHERE order_id = NEW.order_id AND seq = NEW.seq)
BEGIN SELECT RAISE(ABORT, 'a decision is never replaced'); END;

-- Deleted only with its order (the account's delete, by cascade): a lone delete while the order stands is refused.
CREATE TRIGGER executor_settlements_go_only_with_their_order
BEFORE DELETE ON executor_settlements
WHEN EXISTS (SELECT 1 FROM executor_orders WHERE id = OLD.order_id)
BEGIN SELECT RAISE(ABORT, 'a decision goes only with its order'); END;
