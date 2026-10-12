-- 0028 — a #result's closed volume: how much of the position its closing deal closed (session UX-5, D-498).
--
-- Migrations are APPEND-ONLY. Never edit this file once it has run anywhere; add a new numbered file instead.
--
-- One closing deal is one #result (PHASE2_MT5_FILL_SPEC §7.3), so a position closed in parts is several results —
-- and until now none of them said how much it closed. 0026's header and `shared/trade-outcome.ts` both note the gap:
-- "A #result does not store the volume its deal closed". His FeneFX position 12497401, a 3.30-lot sell closed as
-- 1.65 + 1.65, read as two results with nothing to tell a half from the whole.
--
--   closed_volume_lots_hundredths   the closing deal's volume, 1 = 0.01 lot      NULL = typed, or not read yet
--
-- The unit is `volume_lots_hundredths`'s own (0002): an exact integer of hundredths of a lot, as the connector sends
-- it (`normalize.volume_hundredths`). It is a column of its own and not `volume_lots_hundredths` because 0014's table
-- CHECK holds that one NULL on every kind but #trade and #plan, and relaxing a table CHECK is a rebuild of `cards`.
--
-- Not money. No balance term, P/L term or R names it (`shown-only-stops.test.ts`); "1.65 of 3.30" is shown, and the
-- "of" is the trade's own volume, read through `settles_card_id` on every read and stored nowhere.
--
-- Only MetaTrader's fact fills it: the day sync and automatic recording when they create the #result, and — blank
-- only, once — a sync that reads the deal of a result already in the journal (`card-closed-volume.ts`). That second
-- path is what 0024's three never had: its one-time backfill is deleted in this same session (D-497), and a result
-- written before 0028 would otherwise never learn its volume. No form or route may send it (`card-input.ts`).
--
-- `ALTER TABLE … ADD COLUMN` only — the shape of 0024. No rebuild. Every existing row reads NULL, which is what it is:
-- not read, never zero.
--
-- ## The CHECKs, each named so `refusedBy` can say which fired
--
-- - A #result's only, and positive: a deal that closed nothing is not a deal.
-- - MetaTrader's: a card with no ticket holds none (a typed result cannot type one).
--
-- Applied to his journal only by `pnpm db:migrate` (D-294), which takes the pre-migration image first (D-261b).

ALTER TABLE cards ADD COLUMN closed_volume_lots_hundredths INTEGER
  CONSTRAINT closed_volume_only_on_a_result
  CHECK (closed_volume_lots_hundredths IS NULL OR (kind = 'RESULT' AND closed_volume_lots_hundredths > 0))
  CONSTRAINT closed_volume_is_metatraders
  CHECK (closed_volume_lots_hundredths IS NULL OR mt5_ticket IS NOT NULL);
