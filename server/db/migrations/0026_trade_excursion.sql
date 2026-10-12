-- 0026 — how far a closed #trade went for him and against him (EXIT-PRICE part 2, D-474 …).
--
-- Four columns on `cards`, all MetaTrader's, all on a TRADE, written once after the position's last exit:
--
--   mfe_price_scaled       the most favourable PRICE LEVEL the position saw   (a buy: the highest; a sell: the lowest)
--   mae_price_scaled       the most adverse price level it saw                (a buy: the lowest;  a sell: the highest)
--   avg_exit_price_scaled  the volume-weighted average of its closing deals, rounded half away from zero
--   excursion_timeframe    the bars the two extremes were read from — 'M1', the only timeframe read today
--
-- WHY LEVELS AND NOT DISTANCES, AND WHY NO R. The entry and "stop when set" on a #trade are his to correct. A stored
-- distance, a stored R or a stored percentage would go on saying what was true before the correction; a level is what
-- the market did and stays true. MFE and MAE as a move, as R, and the exit efficiency are derived from these on every
-- read (`shared/excursion.ts`) and stored nowhere — D-462's reasoning for slippage, one card along.
--
-- WHY THEY ARE STORED AT ALL (D-003 is not broken). They are not a function of the journal's state: they are a reading
-- of the broker's bar history, which the broker does not keep for ever. Not stored, the figure is gone the day the
-- bars are.
--
-- WHY THE AVERAGE EXIT IS HERE. A #result does not store the volume its deal closed, so the average exit of a position
-- closed in parts cannot be derived from cards. It is computed when the deals are in hand, beside the extremes
-- (owner's ruling, 2026-10-12).
--
-- NO SCALE COLUMN, unlike 0024's exit price: a #trade has a symbol, so these are in its instrument's scale like every
-- other price on the row (0003's rule), and `excursion_has_its_symbol` holds that there is one.
--
-- ALL FOUR OR NONE. A most-favourable level without its most-adverse one, or either without the bars they came from,
-- is half a reading. `excursion_is_metatraders` is 0024's rule: no ticket, no fact.
--
-- NONE OF THEM IS MONEY and none feeds the balance, P/L or R: `shown-only-stops.test.ts` holds that by name.
--
-- `ALTER TABLE … ADD COLUMN` only — the shape of 0012, 0017, 0023 and 0024: no rebuild, so no cascade to reason about.
-- Every existing row gets four NULLs, which every CHECK below allows. Each CHECK is named so `refusedBy` can say which.

ALTER TABLE cards ADD COLUMN mfe_price_scaled INTEGER
  CONSTRAINT excursion_only_on_a_trade
  CHECK (mfe_price_scaled IS NULL OR (kind = 'TRADE' AND mfe_price_scaled > 0))
  CONSTRAINT excursion_is_metatraders
  CHECK (mfe_price_scaled IS NULL OR mt5_ticket IS NOT NULL)
  CONSTRAINT excursion_has_its_symbol
  CHECK (mfe_price_scaled IS NULL OR symbol IS NOT NULL);

ALTER TABLE cards ADD COLUMN mae_price_scaled INTEGER
  CONSTRAINT excursion_has_both_extremes
  CHECK ((mae_price_scaled IS NULL) = (mfe_price_scaled IS NULL))
  CONSTRAINT excursion_adverse_is_a_price
  CHECK (mae_price_scaled IS NULL OR mae_price_scaled > 0);

ALTER TABLE cards ADD COLUMN avg_exit_price_scaled INTEGER
  CONSTRAINT excursion_has_its_average_exit
  CHECK ((avg_exit_price_scaled IS NULL) = (mfe_price_scaled IS NULL))
  CONSTRAINT excursion_average_exit_is_a_price
  CHECK (avg_exit_price_scaled IS NULL OR avg_exit_price_scaled > 0);

ALTER TABLE cards ADD COLUMN excursion_timeframe TEXT
  CONSTRAINT excursion_has_its_timeframe
  CHECK ((excursion_timeframe IS NULL) = (mfe_price_scaled IS NULL))
  CONSTRAINT excursion_timeframe_is_known
  CHECK (excursion_timeframe IS NULL OR excursion_timeframe IN ('M1'));
