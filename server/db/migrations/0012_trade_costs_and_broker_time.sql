-- 0012 — what the broker charged, and what the broker's own clock said (day 21B).
--
-- Migrations are APPEND-ONLY. Never edit this file once it has run anywhere; add a new
-- numbered file instead.
--
-- These are the "cost columns" every document since day 10 has deferred to the MetaTrader phase
-- (`TRADING_MATH_AUDIT_AND_PLACEMENT.md` §1.6, `PHASE5_BEFORE_MT5_SPEC.md` §8, D-230). They land
-- now because day 21 part A made them readable: `history_deals_get` is on the connector's
-- read-only allow-list, and a deal states its own commission and swap.
--
--   commission_minor    what the broker charged for the execution     NULL = not recorded
--   swap_minor          financing on the position                     NULL = not recorded
--   mt5_broker_time     the broker's wall clock, verbatim, NO offset  NULL = not from a terminal
--
-- `ALTER TABLE … ADD COLUMN` only — the shape of 0005, 0006, 0007, 0008, 0010 and 0011. No
-- rebuild, no `DROP TABLE`, so none of the cascade hazard in `ARCHITECTURE.md` §3. Every existing
-- row reads NULL for all three, which is what they are: no card in the journal was filled from a
-- deal, because until today nothing could be.
--
-- ## WHY THIS FILE IS 0012 AND NOT 0013
--
-- `PROMPT_DAY22.md` §3a originally claimed `0012` for the US30 row, and the owner ruled on
-- 2026-10-07 that this file takes `0012` and US30 becomes `0013`. The reason is the runner: it
-- reads the directory, sorts lexicographically, and skips whatever `schema_migrations` already
-- holds. A `0012` added *after* a `0013` had been applied would therefore run **after** it on this
-- machine and **before** it on a fresh one — two different schemas from one set of files. D-273's
-- "before 0012 ships" refers to the US30 migration whatever its number; the gate is that session.
--
-- ## Why the numbers are integers and why there are two of them, not one
--
-- Money is integer minor units (`CLAUDE.md` rule 1), and these are **signed**: a commission is
-- negative, and so is a swap he pays. Zero is a real answer, not an absence — every intraday deal
-- he has carries `swap 0.00`, and `signed_minor` in the connector permits it while refusing
-- anything that is not a whole number of cents.
--
-- They are separate columns because `profit_minor` on a `#result` is the NET figure (D-223: *"in
-- MetaTrader, Profit + Commission + Fee + Swap from the same History row"*). Net R is
-- `(gross − costs) ÷ initial risk`, and a journal that only ever stored the net cannot tell the
-- two apart afterwards — which is exactly why §1.6 says every expectancy figure is optimistic
-- until costs are stored separately.
--
-- **There is deliberately no `fee_minor`.** Every one of the fourteen deals on 53196379 reads
-- `fee 0.00`, and the day reconciles to the cent without one: 10000 deposited, −65.06 profit,
-- −6.31 commission, 0 swap → 9928.63, which is `account_info().balance` exactly (D-277). A column
-- that is always zero is one nothing reads, whose shape can be wrong without anyone finding out
-- (`PHASE2_MT5_FILL_SPEC.md` §17) — so `shared/trade-fill.ts` REFUSES a deal carrying a fee
-- instead, naming the figure. Losing the money silently would be worse than either.
--
-- ## The CHECKs, and why each is named
--
-- SQLite reports an unnamed CHECK by quoting its whole expression, so a test asserting *which*
-- rule refused a row would have to match that string (0008's reason, 0011's practice). Named, the
-- message is one token, and `refusedBy` in the integration tests can say which.
--
-- `ADD COLUMN` may carry a CHECK naming another column — D-227, verified on SQLite 3.53.4 by
-- `sqlite-add-column-check.integration.test.ts`, and relied on by 0008, 0010 and 0011. SQLite
-- tests it against the rows already there; every existing row is NULL, so all of them pass.
--
-- ### Why the kind-conditional CHECKs say TRADE and not TRADE-or-RESULT
--
-- `scope-warden` ruled this, bindingly, twice: once when day 21 was planned and again when 21B
-- was. A `#result` filled from the CLOSING deal is **day 23**, and nothing today populates,
-- reads or tests one of these columns on a RESULT row. Writing the CHECK permissively for a kind
-- with no reader is the "column nothing reads" problem of §17 moved onto a CHECK clause.
--
-- **The cost of that is real and is recorded rather than discovered:** SQLite cannot ALTER a
-- CHECK, so widening these to RESULT means rebuilding `cards`. That rebuild is already scheduled
-- and already gated on *this* session — `PHASE5_BEFORE_MT5_SPEC.md` §8 names the result→trade
-- link as its one customer and "when the MetaTrader phase builds the cost columns" as its gate —
-- and that section already says the rebuild "carries every CHECK change foreseeable at that time".
-- **This is one of them.** Day 23 must widen these three CHECKs to RESULT in the same rebuild.
--
-- ## The broker's clock, stored with no offset on purpose
--
-- `mt5_broker_time` holds what MetaTrader's History tab shows — `2026-10-06T11:35:33` — and
-- claims no zone, because the connector measured no zone (D-275, D-276). The converted instant
-- lives in `occurred_at` in HIS offset, so a card prints the minute he lived through; keeping the
-- raw stamp beside it means a later fault in the conversion is recoverable rather than baked in
-- (`PHASE2_MT5_FILL_SPEC.md` §5), and the measured offset stays derivable as the difference
-- between the two. **`day` is not derived from either, ever** (§6's date banner).
--
-- Its CHECK pins the shape — ten digits, `T`, eight more — and REFUSES a trailing offset, which
-- is the one wrong value that would otherwise look right: `…T11:35:33+03:00` would silently claim
-- the journal knows a zone it never measured. GLOB has no alternation and no repetition count, so
-- the shape is spelled out character by character, the way 0008's ticket CHECK spells its tail.
--
-- ## Written while
--
-- `pnpm dev` is NOT running and no `node --watch` exists anywhere on this machine (checked by
-- reading every node process's command line, not by assuming). The logon journal server IS up on
-- 8787 as `node server/main.ts --client dist` — no watcher — so this file is inert to it until it
-- is deliberately restarted, which is when D-261b's pre-migration image will be written. That is
-- §3's banner as D-231 narrowed it: the hazard is a watcher re-running migrations on save.

-- ---------------------------------------------------------------------------------------------
-- What the broker charged
-- ---------------------------------------------------------------------------------------------

ALTER TABLE cards ADD COLUMN commission_minor INTEGER
  CONSTRAINT commission_only_on_a_trade
  CHECK (commission_minor IS NULL OR kind = 'TRADE');

ALTER TABLE cards ADD COLUMN swap_minor INTEGER
  CONSTRAINT swap_only_on_a_trade
  CHECK (swap_minor IS NULL OR kind = 'TRADE');

-- ---------------------------------------------------------------------------------------------
-- What the broker's clock said
-- ---------------------------------------------------------------------------------------------

ALTER TABLE cards ADD COLUMN mt5_broker_time TEXT
  CONSTRAINT broker_time_only_on_a_trade
  CHECK (mt5_broker_time IS NULL OR kind = 'TRADE')
  CONSTRAINT broker_time_has_no_offset
  CHECK ( mt5_broker_time IS NULL OR
          mt5_broker_time GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]' );
