-- 0008 — which broker account a journal account is, and which MetaTrader object a card was filled from.
--
-- `PROMPT_DAY18.md` §1, executing D-244 (the binding) and D-233/D-235 (the namespaced ticket and its
-- uniqueness). Both columns land with their reader, in the `#plan` fill session, for the reason that
-- has deferred `risk_amount_minor` for weeks: a column nothing reads is a column whose shape can be
-- wrong without anyone finding out (`PHASE2_MT5_FILL_SPEC.md` §17).
--
--   mt5_account_number   the broker login this journal account IS        NULL = not bound yet
--   mt5_ticket           'ORDER:<n>' | 'POSITION:<n>' | 'DEAL:<n>'       NULL = hand-written
--
-- `ALTER TABLE … ADD COLUMN` only, the shape of 0005, 0006 and 0007: no rebuild, no DROP TABLE, so
-- none of the cascade hazard in ARCHITECTURE.md §3. The deferred `cards` rebuild stays deferred — it
-- has one reason (the result→trade link, for Net R) and one gate (the cost columns), and nothing here
-- opens it (D-230). Existing rows read NULL for both, which is what they are: no account is bound, and
-- every card in the journal was typed by hand.
--
-- A column CHECK is allowed in ADD COLUMN and SQLite tests it against the rows already there — D-227,
-- verified on 3.53.4 by `sqlite-add-column-check.integration.test.ts`. Every existing row is NULL, so
-- both CHECKs pass.
--
-- Written with `pnpm dev`, the e2e server and the logon server confirmed stopped — nothing listening on
-- 8787, 5173 or 8799 — because on this machine saving a .sql file can run it against the real journal
-- (D-089, and §3's banner as D-231 narrowed it).

-- ---------------------------------------------------------------------------------------------
-- accounts — the broker login, nullable (D-244)
-- ---------------------------------------------------------------------------------------------
--
-- The journal's account and the terminal's account are two different things and can disagree, and
-- until now nothing in the app could tell (D-238). Three states, and the fill acts on each: NULL asks
-- once, explicitly; set and matching proceeds; set and NOT matching refuses. The refusal is not a
-- breach of the advisory-only rule — a warning about his judgement never blocks, but a mismatch
-- between two systems is not a judgement, it is an error.
--
-- INTEGER, not TEXT: an MT5 login is a number, the connector already reads it as one
-- (`TerminalSnapshotSchema.account.number`, `z.int().positive()`), and storing it as text would invite
-- '53080421' and ' 53080421' to be different accounts.
--
-- No UPDATE seeding it, unlike 0005's thresholds. There is nothing to seed it FROM: the terminal is
-- the only thing that knows the number, this file cannot read it, and a guessed binding is exactly the
-- silent bind D-244 refuses.

ALTER TABLE accounts ADD COLUMN mt5_account_number INTEGER
  CHECK (mt5_account_number IS NULL OR mt5_account_number > 0);

-- ---------------------------------------------------------------------------------------------
-- cards — the ticket, carrying its namespace (D-233)
-- ---------------------------------------------------------------------------------------------
--
-- The stored value names WHAT IT IDENTIFIES. In MT5 a position's identifier is normally the ticket of
-- the order that opened it, so a bare number would mean different things on different cards — one
-- column with two meanings, which this project refuses everywhere else. The prefix is written once, at
-- the connector boundary, from the MT5 function the value came from, and is never inferred from the
-- card's kind.
--
-- ## The CHECK, and why it is written this way
--
-- It is `TicketSchema`'s regex — /^(ORDER|POSITION|DEAL):[1-9][0-9]*$/ — in a language with no regex:
--
--   * GLOB has no alternation, so the three prefixes are three GLOBs ORed. Each also pins the first
--     digit to [1-9], which is where the leading zero is refused.
--   * GLOB `*` matches ANY characters, not any digits, so "the rest is all digits" cannot be written
--     positively. It is written as a negation instead: the tail must not contain a non-digit.
--   * `substr` and `instr` are deterministic, so they are allowed in a CHECK — the same reasoning 0007
--     applies to `unixepoch(deleted_at)`. Only 'now' is forbidden.
--
-- Refused, each proven as its own case: a bare number, an unknown prefix, a prefix that merely starts
-- like one ('ORDERS:123'), a leading zero, a non-digit in the tail, and a second colon.
--
-- The Zod schema is the first line of defence and gives the better message; this is the guarantee.

-- The constraint is **named**, unlike every other CHECK in this schema, and for a practical reason:
-- SQLite reports an unnamed CHECK by quoting its whole expression, and this one is five lines long. A
-- test that asserts which rule refused a row (the `refusedBy` discipline in
-- `sqlite-add-column-check.integration.test.ts` — a bare /CHECK/ matcher can pass for the wrong reason)
-- would otherwise have to match that whole string. With a name the message is one token.
ALTER TABLE cards ADD COLUMN mt5_ticket TEXT
  CONSTRAINT mt5_ticket_is_namespaced
  CHECK ( mt5_ticket IS NULL OR (
       ( mt5_ticket GLOB 'ORDER:[1-9]*'
      OR mt5_ticket GLOB 'POSITION:[1-9]*'
      OR mt5_ticket GLOB 'DEAL:[1-9]*' )
   AND substr(mt5_ticket, instr(mt5_ticket, ':') + 1) NOT GLOB '*[^0-9]*' ) );

-- ---------------------------------------------------------------------------------------------
-- The double-fill guard (D-235, `PHASE2_MT5_FILL_SPEC.md` §7)
-- ---------------------------------------------------------------------------------------------
--
-- This index exists to stop ONE EXECUTION BEING COUNTED TWICE. Without it, pressing the fill twice on
-- one order writes two `#plan` cards about one position and nothing in the app would ever say so.
--
-- Every term is load-bearing, and the one most likely to be "simplified" away is `kind`:
--
--   kind         a `#plan`, a `#trade` and a `#result` about one position are THREE RECORDS OF ONE
--                THING, not three counts of it. A plan counts nothing (`affectsBalance: false`), and
--                the plan/trade symmetry exists precisely because both describe the same position. So
--                double-counting means two cards OF ONE KIND on one ticket. Reducing this to
--                (account_id, mt5_ticket) looks simpler and would refuse the plan/trade pair this
--                project was built to record. `kind` never changes after creation (`NEVER_UPDATED`),
--                so the key is stable.
--
--   account_id   two accounts at two brokers may legitimately see the same ticket number.
--
--   mt5_ticket IS NOT NULL
--                partial, so hand-written cards — every card in the journal today — are exempt. A
--                unique index over NULLs would refuse the second hand-written card outright.
--
--   deleted_at IS NULL
--                a deleted card is not in the journal, so its ticket is free (D-229). Without this
--                term, deleting a card by mistake means the order it came from can NEVER be recorded
--                again, and the refusal would point at a card he cannot see. Every other query already
--                treats deleted cards this way (14e).
--
-- A partial close is two closing deals and may therefore have two `#result` cards, one per DEAL:
-- ticket. That is two executions, each counted once — not a hole in this index.

CREATE UNIQUE INDEX idx_cards_ticket ON cards(account_id, kind, mt5_ticket)
  WHERE mt5_ticket IS NOT NULL
    AND deleted_at IS NULL;
