-- 0011 — a figure may also be confirmed by a REAL FILL, and the fill is stored with it (day 20 §1).
--
-- Migrations are APPEND-ONLY. Never edit this file once it has run anywhere; add a new
-- numbered file instead.
--
-- ## What settled this, and why a second kind of confirmation exists at all
--
-- D-259 refused Alpari's own `symbol_info` for XAUUSD because it contradicts itself: its tick
-- pair derives 1000 minor units per price unit per lot, its contract size derives 10000, and the
-- journal will not arbitrate between two fields of one broker. That refusal still fires, and
-- NOTHING HERE CHANGES IT — the broker is still self-contradictory.
--
-- What changed is that real money has now answered the question. On login 53196379, position
-- ticket 385735537: BUY 0.01 lot XAUUSD, opened 2026-10-06 11:35:33 at 4146.74, closed 11:42:25
-- at 4152.00, profit 5.26 USD.
--
--     from the contract size:  (4152.00 - 4146.74) x 0.01 x 100  =  5.26   <- what he was paid
--     from the tick value:     (4152.00 - 4146.74) x 0.01 x 10   =  0.53
--
-- So `trade_contract_size` is right, `trade_tick_value` is wrong on this broker by exactly 10x,
-- and the journal's seeded 10000 is correct. That is the same check migration 0002's comment did
-- by hand (0.02 lot, 4394.12 -> 4389.41, $9.42) — now redone on the CURRENT login, because 0002's
-- was measured on `53080421`, which Alpari has since closed.
--
-- A fill is EVIDENCE OF A DIFFERENT KIND from a specification reading. `symbol_info` is the broker
-- describing itself; a fill is the broker paying out. The second cannot be argued with, which is
-- why it is allowed to confirm a figure the first one cannot.
--
-- ## Why the login goes in `fill_login` and not in `confirmed_login`
--
-- Migration 0010's CHECK says MT5 **if and only if** `confirmed_login` is named, and its own note
-- rules out a login on a MANUAL row deliberately. This file does not touch that, for two reasons.
--
-- The practical one: SQLite cannot ALTER an existing CHECK, so relaxing 0010's would mean
-- rebuilding this table — and `cards.symbol REFERENCES instruments(symbol)`, so a rebuild means
-- `DROP TABLE instruments` under live foreign keys. That is 0002's cascade hazard, re-entered for
-- a one-row table.
--
-- The better one: two columns say something one column could not.
--
--     confirmed_login   this terminal's `symbol_info` AGREED with these figures
--     fill_login        a FILL on this account PROVED these figures
--
-- Collapsing those into one column would erase exactly the distinction `value_source` exists for.
-- A later reader can now see not only that a figure was checked, but what checked it.
--
-- ## The invariant, in both directions, held by the schema
--
--     SEEDED  ->  confirmed_login NULL,     all six fill columns NULL
--     MT5     ->  confirmed_login NOT NULL, all six fill columns NULL
--     MANUAL  ->  confirmed_login NULL,     all six fill columns NOT NULL
--
-- 0010 holds the first column of that table, this file holds the second. Neither `value_source`
-- nor the evidence can move without the other, in either direction, for either kind of evidence
-- (CLAUDE.md rule 4). There is no state in which this table claims to be confirmed and cannot say
-- by what.
--
-- ## Why a column CHECK rather than a rebuild, and why each column carries TWO named ones
--
-- The `ADD COLUMN … CHECK (<another column>)` pattern is D-260's, and
-- `sqlite-add-column-check.integration.test.ts` exists because the second half of it is observed
-- rather than documented. **Re-verified against this SQLite (3.53.4) before this file was
-- written**, including the part that is new here: a single `ADD COLUMN` may carry MORE THAN ONE
-- named column constraint, both are kept in the stored DDL, and both are enforced on every later
-- write.
--
-- They are separate and named for 0008's reason, which matters more with twelve of them: SQLite
-- reports an unnamed CHECK by quoting its whole expression, so a test matching a bare /CHECK/ can
-- pass for the wrong reason. Named, every refusal is one token — `fill_login_iff_manual` is a
-- different failure from `fill_login_is_an_account`, and a test can say which it meant.
--
-- ## What is deliberately NOT a column here
--
--   * DIRECTION. The arithmetic that vouches for the multiplier is a MAGNITUDE — price distance x
--     volume x value — and it is the same for a BUY that gained 5.26 and a SELL that lost it. A
--     direction column would be stored and never read, and `fill_profit_minor` already carries the
--     sign.
--   * THE OPEN AND CLOSE INSTANTS. Nothing derives anything from them; `updated_at` records when
--     the confirmation was made, and the ticket is what identifies the fill in the terminal.
--   * COMMISSION. His balance moved 5.12, not 5.26, and the 0.14 is presumably commission
--     (~14 USD/lot round trip). It is NOT recorded here because it has not been read from the
--     deal's own `commission` field — that happens when `#trade` reads deals. A number copied
--     from a subtraction is not a reading, and this table has had enough of those.
--
-- ## The existing row
--
-- `ADD COLUMN` gives every existing row NULL, and the seeded XAUUSD row is `SEEDED`, so all six
-- CHECKs pass unchanged. No backfill and no `UPDATE` in this file: the confirmation is an act he
-- performs on a screen, with the terminal present and the login asserted, and stamping it here
-- would be the migration inventing the evidence instead of recording his.

ALTER TABLE instruments ADD COLUMN fill_login INTEGER
  CONSTRAINT fill_login_iff_manual
  CHECK ((value_source = 'MANUAL') = (fill_login IS NOT NULL))
  CONSTRAINT fill_login_is_an_account
  CHECK (fill_login IS NULL OR fill_login > 0);

-- `POSITION:<n>` or `DEAL:<n>`, never `ORDER:<n>` — D-233's namespaces, narrowed to the two that
-- can have been FILLED. A pending order has not been executed, so it proves nothing about money.
-- The expression is 0008's `mt5_ticket_is_namespaced` with the first alternative removed.
ALTER TABLE instruments ADD COLUMN fill_ticket TEXT
  CONSTRAINT fill_ticket_iff_manual
  CHECK ((value_source = 'MANUAL') = (fill_ticket IS NOT NULL))
  CONSTRAINT fill_ticket_is_a_filled_namespace
  CHECK ( fill_ticket IS NULL OR (
       ( fill_ticket GLOB 'POSITION:[1-9]*'
      OR fill_ticket GLOB 'DEAL:[1-9]*' )
   AND substr(fill_ticket, instr(fill_ticket, ':') + 1) NOT GLOB '*[^0-9]*' ) );

-- Scaled by the instrument's own `price_scale`, like every price in `cards` (D-096).
ALTER TABLE instruments ADD COLUMN fill_open_price_scaled INTEGER
  CONSTRAINT fill_open_price_iff_manual
  CHECK ((value_source = 'MANUAL') = (fill_open_price_scaled IS NOT NULL))
  CONSTRAINT fill_open_price_is_positive
  CHECK (fill_open_price_scaled IS NULL OR fill_open_price_scaled > 0);

ALTER TABLE instruments ADD COLUMN fill_close_price_scaled INTEGER
  CONSTRAINT fill_close_price_iff_manual
  CHECK ((value_source = 'MANUAL') = (fill_close_price_scaled IS NOT NULL))
  CONSTRAINT fill_close_price_is_positive
  CHECK (fill_close_price_scaled IS NULL OR fill_close_price_scaled > 0);

-- Hundredths of a lot, as everywhere else: 1 is 0.01, and his fill was exactly that.
ALTER TABLE instruments ADD COLUMN fill_volume_lots_hundredths INTEGER
  CONSTRAINT fill_volume_iff_manual
  CHECK ((value_source = 'MANUAL') = (fill_volume_lots_hundredths IS NOT NULL))
  CONSTRAINT fill_volume_is_positive
  CHECK (fill_volume_lots_hundredths IS NULL OR fill_volume_lots_hundredths > 0);

-- Signed: a losing fill proves the multiplier exactly as well as a winning one, and its profit is
-- negative. `<> 0` rather than `> 0` — but never zero, because a fill that paid nothing says
-- nothing about what a price unit is worth.
ALTER TABLE instruments ADD COLUMN fill_profit_minor INTEGER
  CONSTRAINT fill_profit_iff_manual
  CHECK ((value_source = 'MANUAL') = (fill_profit_minor IS NOT NULL))
  CONSTRAINT fill_profit_is_not_zero
  CHECK (fill_profit_minor IS NULL OR fill_profit_minor <> 0);
