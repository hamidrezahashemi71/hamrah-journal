-- 0010 — a confirmation from MetaTrader names the login it was checked against (day 19 §1).
--
-- Migrations are APPEND-ONLY. Never edit this file once it has run anywhere; add a new
-- numbered file instead.
--
-- ## Why the row has to say which login
--
-- `instruments` is GLOBAL — one row per symbol, shared by every journal account. But a
-- confirmation is not global: it is one reading, from one terminal, logged in to one broker
-- account, at one instant. `value_source = 'MT5'` on its own says "a terminal agreed with this"
-- and leaves out the only part a later reader needs, which is *whose* terminal.
--
-- That gap is not hypothetical here. The ten cards this row prices were all written under
-- `Alpari-MT5-Demo-53080421`, an account Alpari has since CLOSED, and any confirmation recorded
-- from now on is read from a different login on a different account. Without this column the
-- journal would say its gold multiplier is broker-checked and give no way to notice that the
-- login which checked it has never traded a single one of the cards it prices.
--
-- ## The CHECK, and why it is a column constraint rather than a table rebuild
--
-- SQLite cannot `ALTER` a table-level CHECK, and ARCHITECTURE.md §7's banner says so. But a
-- CHECK attached to a NEW column may reference other columns, and it is enforced on every later
-- write to the table — verified against this SQLite (3.53.4) before this file was written, in all
-- four directions:
--
--     UPDATE … SET value_source='MT5'                        -> refused (no login named)
--     UPDATE … SET confirmed_login=53196379                  -> refused (not an MT5 row)
--     UPDATE … SET value_source='MT5', confirmed_login=…     -> allowed
--     UPDATE … SET value_source='SEEDED', confirmed_login=NULL -> allowed
--
-- So the invariant **MT5 if and only if a login is named** lives in the schema (CLAUDE.md rule 4)
-- and costs no table rebuild. That matters more than usual: `cards.symbol REFERENCES
-- instruments(symbol)`, so rebuilding this table means `DROP TABLE instruments` under live
-- foreign keys — 0002's cascade hazard, re-entered for a one-row table. Not worth it for an
-- invariant an `ADD COLUMN` can hold just as well.
--
-- ## What this rules out, deliberately
--
-- A `MANUAL` row cannot carry a login. A figure he corrected by hand is not a figure MetaTrader
-- confirmed, even if he read MetaTrader first, and a column that recorded both would make the two
-- indistinguishable — which is the whole reason `value_source` exists (0002's comment).
--
-- Nothing in the app writes `MANUAL` today; `confirmFromMt5` is the only writer of either column
-- and sets both in one statement.
--
-- ## The existing row
--
-- `ADD COLUMN` gives every existing row NULL, and the seeded XAUUSD row is `SEEDED`, so it
-- satisfies the CHECK unchanged. No backfill, and no `UPDATE` in this file: the seeded row has
-- never been confirmed by any terminal, and recording a login for it here would be inventing
-- evidence.

ALTER TABLE instruments ADD COLUMN confirmed_login INTEGER
  CHECK (
    ((value_source = 'MT5') = (confirmed_login IS NOT NULL))
    AND (confirmed_login IS NULL OR confirmed_login > 0)
  );
