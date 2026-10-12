-- 0027 — an instrument is defined PER JOURNAL ACCOUNT (INSTR-1, D-481 …).
--
-- Migrations are APPEND-ONLY. Never edit this file once it has run anywhere; add a new numbered file instead.
--
-- WHY. `instruments` was global: one row per symbol, shared by every account (0010 says so in capitals). On
-- 2026-10-12 a second broker quoted XAUUSD with three decimals where the journal's row says two. Cards store no
-- scale (D-003, D-088): every entry, stop, target, money at risk and R is read through `cards.symbol` at the moment
-- it is shown. So the row could not be changed — that would re-price every card already written on the first
-- broker — and it could not be shared. A definition gains an OWNER, not a new value.
--
-- WHAT CHANGES, and nothing else:
--
--   1. `instruments` is keyed `(account_id, symbol)`, and goes with its account (`ON DELETE CASCADE`).
--   2. It gains six columns saying what the terminal's `symbol_info` said when a definition was read from it.
--      All six or none: a row carried over from before this file has none.
--   3. `cards` is rebuilt for one reason: its symbol now references `(account_id, symbol)`. SQLite cannot ALTER a
--      foreign key, so this is 0015's rebuild once more — every column, CHECK and index as 0026 left them.
--   4. `instrument_confirmation_history` is keyed to the account's definition the same way.
--
-- WHAT IS CARRIED OVER. Every row the table held is copied, FIGURE FOR FIGURE AND WITH ITS EVIDENCE, to each
-- account that has at least one card naming a symbol. Those accounts were priced by these rows yesterday and are
-- priced by the same numbers today — `migrate-instruments-per-account.integration.test.ts` holds that every such
-- card reads back identically. An account with no such card gets NO definition: nothing it holds was ever priced
-- by the old rows, and handing it another broker's figures is exactly the guess this file exists to end. Its
-- symbols are defined from its own terminal, once (`defineFromTerminal`).
--
-- The evidence on a carried row is copied as it stands and stays true: `confirmed_login` and `fill_login` name the
-- login whose terminal agreed or whose fill paid out, which may be another account's. The row says whose.
--
-- THE RUNNER turns foreign keys off outside the transaction and runs `foreign_key_check` inside it (`migrate.ts`),
-- so no cascade fires on the three DROPs and a card left without its definition rolls the whole file back.

-- ## 1. `instruments`, per account

CREATE TABLE instruments_new (
  -- **NEW IN 0027.** Whose definition this is. It goes when the account goes.
  account_id           TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  symbol               TEXT NOT NULL,
  price_scale          INTEGER NOT NULL,   -- 100 for a 2-decimal XAUUSD, 1000 for a 3-decimal one
  value_per_unit_minor INTEGER NOT NULL,   -- minor units per 1.00 price unit per 1.00 lot
  lot_step             INTEGER NOT NULL,   -- hundredths of a lot: 1 = 0.01
  min_lot              INTEGER NOT NULL,   -- hundredths of a lot
  value_source         TEXT NOT NULL DEFAULT 'SEEDED',
  created_at           TEXT NOT NULL,      -- ISO-8601 with offset
  updated_at           TEXT NOT NULL,

  -- (0010) Named in 0027; the rule is unchanged.
  confirmed_login INTEGER
  CONSTRAINT confirmed_login_iff_mt5
  CHECK (
    ((value_source = 'MT5') = (confirmed_login IS NOT NULL))
    AND (confirmed_login IS NULL OR confirmed_login > 0)
  ),

  -- (0011) The fill that proved the figures: all six on a MANUAL row, none on any other.
  fill_login INTEGER
  CONSTRAINT fill_login_iff_manual
  CHECK ((value_source = 'MANUAL') = (fill_login IS NOT NULL))
  CONSTRAINT fill_login_is_an_account
  CHECK (fill_login IS NULL OR fill_login > 0),

  fill_ticket TEXT
  CONSTRAINT fill_ticket_iff_manual
  CHECK ((value_source = 'MANUAL') = (fill_ticket IS NOT NULL))
  CONSTRAINT fill_ticket_is_a_filled_namespace
  CHECK ( fill_ticket IS NULL OR (
       ( fill_ticket GLOB 'POSITION:[1-9]*'
      OR fill_ticket GLOB 'DEAL:[1-9]*' )
   AND substr(fill_ticket, instr(fill_ticket, ':') + 1) NOT GLOB '*[^0-9]*' ) ),

  fill_open_price_scaled INTEGER
  CONSTRAINT fill_open_price_iff_manual
  CHECK ((value_source = 'MANUAL') = (fill_open_price_scaled IS NOT NULL))
  CONSTRAINT fill_open_price_is_positive
  CHECK (fill_open_price_scaled IS NULL OR fill_open_price_scaled > 0),

  fill_close_price_scaled INTEGER
  CONSTRAINT fill_close_price_iff_manual
  CHECK ((value_source = 'MANUAL') = (fill_close_price_scaled IS NOT NULL))
  CONSTRAINT fill_close_price_is_positive
  CHECK (fill_close_price_scaled IS NULL OR fill_close_price_scaled > 0),

  fill_volume_lots_hundredths INTEGER
  CONSTRAINT fill_volume_iff_manual
  CHECK ((value_source = 'MANUAL') = (fill_volume_lots_hundredths IS NOT NULL))
  CONSTRAINT fill_volume_is_positive
  CHECK (fill_volume_lots_hundredths IS NULL OR fill_volume_lots_hundredths > 0),

  fill_profit_minor INTEGER
  CONSTRAINT fill_profit_iff_manual
  CHECK ((value_source = 'MANUAL') = (fill_profit_minor IS NOT NULL))
  CONSTRAINT fill_profit_is_not_zero
  CHECK (fill_profit_minor IS NULL OR fill_profit_minor <> 0),

  -- **NEW IN 0027.** What the terminal's `symbol_info` said when this definition was read from it — the broker's
  -- server, the login that answered, both derivations of the multiplier (they need not agree, D-259: the row's
  -- `value_per_unit_minor` is the one the evidence above vouches for), the largest volume, and when it was read.
  -- ALL SIX OR NONE: `spec_server` decides, and each of the other five follows it by name.
  spec_server TEXT
  CONSTRAINT spec_server_is_named
  CHECK (spec_server IS NULL OR (length(spec_server) BETWEEN 1 AND 64 AND instr(spec_server, char(0)) = 0)),

  spec_login INTEGER
  CONSTRAINT spec_login_goes_with_its_server
  CHECK ((spec_login IS NULL) = (spec_server IS NULL))
  CONSTRAINT spec_login_is_an_account
  CHECK (spec_login IS NULL OR spec_login > 0),

  spec_contract_value_per_unit_minor INTEGER
  CONSTRAINT spec_contract_value_goes_with_its_server
  CHECK ((spec_contract_value_per_unit_minor IS NULL) = (spec_server IS NULL))
  CONSTRAINT spec_contract_value_is_positive
  CHECK (spec_contract_value_per_unit_minor IS NULL OR spec_contract_value_per_unit_minor > 0),

  spec_tick_value_per_unit_minor INTEGER
  CONSTRAINT spec_tick_value_goes_with_its_server
  CHECK ((spec_tick_value_per_unit_minor IS NULL) = (spec_server IS NULL))
  CONSTRAINT spec_tick_value_is_positive
  CHECK (spec_tick_value_per_unit_minor IS NULL OR spec_tick_value_per_unit_minor > 0),

  -- In hundredths of a lot, like `lot_step` and `min_lot`.
  max_lot INTEGER
  CONSTRAINT max_lot_goes_with_its_server
  CHECK ((max_lot IS NULL) = (spec_server IS NULL))
  CONSTRAINT max_lot_is_not_below_the_minimum
  CHECK (max_lot IS NULL OR max_lot >= min_lot),

  spec_read_at TEXT
  CONSTRAINT spec_read_at_goes_with_its_server
  CHECK ((spec_read_at IS NULL) = (spec_server IS NULL))
  CONSTRAINT spec_read_at_is_an_instant
  CHECK ( spec_read_at IS NULL OR ( unixepoch(spec_read_at) IS NOT NULL
      AND (spec_read_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR spec_read_at GLOB '*Z') ) ),

  -- **NEW IN 0027.** A definition read from a terminal says which evidence vouches for its multiplier: the
  -- terminal agreeing with itself (MT5) or a closed deal that paid it out (MANUAL). Never neither.
  CONSTRAINT a_read_definition_has_its_evidence
  CHECK (spec_server IS NULL OR value_source IN ('MT5', 'MANUAL')),

  CHECK (value_source IN ('SEEDED','MANUAL','MT5')),
  -- **NEW IN 0027**, and until now only the schema's rule (`PriceScaleSchema`): a scale is a power of ten. There is
  -- no number of decimal places for 256, and a row can now be written at runtime.
  CONSTRAINT price_scale_is_a_power_of_ten
  CHECK (price_scale IN (1, 10, 100, 1000, 10000, 100000, 1000000, 10000000, 100000000)),
  -- Every one of these is a divisor or a multiplier in the position-size calculation. A zero or a
  -- negative would not be a wrong number on screen; it would be a division by zero or a lot size
  -- with the sign flipped, on the field that decides how much money is at risk.
  CHECK (value_per_unit_minor > 0),
  CHECK (lot_step > 0),
  CHECK (min_lot > 0),

  PRIMARY KEY (account_id, symbol)
);

-- Every old row, to every account that holds a card naming a symbol — deleted cards too, since a deleted card is
-- restored whole (D-218) and must find its definition. Every column named on both sides; the six new ones are NULL.
INSERT INTO instruments_new
  (account_id, symbol, price_scale, value_per_unit_minor, lot_step, min_lot, value_source, created_at, updated_at,
   confirmed_login, fill_login, fill_ticket, fill_open_price_scaled, fill_close_price_scaled,
   fill_volume_lots_hundredths, fill_profit_minor)
SELECT
   a.id, i.symbol, i.price_scale, i.value_per_unit_minor, i.lot_step, i.min_lot, i.value_source, i.created_at, i.updated_at,
   i.confirmed_login, i.fill_login, i.fill_ticket, i.fill_open_price_scaled, i.fill_close_price_scaled,
   i.fill_volume_lots_hundredths, i.fill_profit_minor
  FROM instruments i
  JOIN accounts a
 WHERE EXISTS (SELECT 1 FROM cards c WHERE c.account_id = a.id AND c.symbol IS NOT NULL);

-- ## 2. `instrument_confirmation_history`, per account's definition
--
-- One row per MetaTrader confirmation a fill replaced (D-307), now naming whose definition it is about. Copied to
-- every account the instrument was copied to, for the reason the instrument was. The id is not referred to by
-- anything (`keepReplacedConfirmation` mints it), so each copy takes the old id behind its account's.

CREATE TABLE instrument_confirmation_history_new (
  id              TEXT PRIMARY KEY,
  -- **NEW IN 0027.**
  account_id      TEXT NOT NULL,
  symbol          TEXT NOT NULL,
  confirmed_login INTEGER NOT NULL
  CONSTRAINT history_login_is_an_account
  CHECK ( confirmed_login > 0 ),
  -- The instrument's `updated_at` when the MetaTrader confirmation was written.
  confirmed_at    TEXT NOT NULL
  CONSTRAINT confirmed_at_is_an_instant
  CHECK ( unixepoch(confirmed_at) IS NOT NULL
      AND (confirmed_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR confirmed_at GLOB '*Z') ),
  replaced_at     TEXT NOT NULL
  CONSTRAINT replaced_at_is_an_instant
  CHECK ( unixepoch(replaced_at) IS NOT NULL
      AND (replaced_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR replaced_at GLOB '*Z') ),
  replaced_by_fill_ticket TEXT NOT NULL
  CONSTRAINT history_fill_ticket_is_a_filled_namespace
  CHECK ( ( replaced_by_fill_ticket GLOB 'POSITION:[1-9]*'
         OR replaced_by_fill_ticket GLOB 'DEAL:[1-9]*' )
      AND substr(replaced_by_fill_ticket, instr(replaced_by_fill_ticket, ':') + 1) NOT GLOB '*[^0-9]*' ),

  -- **CHANGED IN 0027:** was `symbol REFERENCES instruments(symbol)`. History is part of its definition and goes
  -- with it — which now can go, with its account.
  CONSTRAINT history_is_about_a_definition
  FOREIGN KEY (account_id, symbol) REFERENCES instruments(account_id, symbol) ON DELETE CASCADE
);

INSERT INTO instrument_confirmation_history_new
  (id, account_id, symbol, confirmed_login, confirmed_at, replaced_at, replaced_by_fill_ticket)
SELECT
   n.account_id || ':' || h.id, n.account_id, h.symbol, h.confirmed_login, h.confirmed_at, h.replaced_at, h.replaced_by_fill_ticket
  FROM instrument_confirmation_history h
  JOIN instruments_new n ON n.symbol = h.symbol;

DROP TABLE instrument_confirmation_history;
DROP TABLE instruments;
ALTER TABLE instruments_new RENAME TO instruments;
ALTER TABLE instrument_confirmation_history_new RENAME TO instrument_confirmation_history;

CREATE INDEX idx_confirmation_history_definition ON instrument_confirmation_history(account_id, symbol);

-- ## 3. `cards` rebuilt: the symbol references the account's own definition
--
-- 0015's template: `cards_new`, every column named on both sides, `DROP`, `RENAME`, every index recreated. The DDL
-- below is `sqlite_master`'s for a journal migrated through 0026 — the `ADD COLUMN`s of 0017 … 0026 sit where SQLite
-- appended them — with exactly two edits, both marked: the `symbol` column lost its single-column reference, and the
-- table gained `symbol_is_defined_on_its_account`.

CREATE TABLE cards_new (
  id            TEXT PRIMARY KEY,
  account_id    TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  day           TEXT NOT NULL,                     -- 'YYYY-MM-DD' LOCAL journal day
  kind          TEXT NOT NULL,
  occurred_at   TEXT NOT NULL,                     -- ISO-8601 with offset
  timeframe     TEXT,
  body          TEXT NOT NULL DEFAULT '',
  profit_minor  INTEGER,                           -- RESULT only
  loss_minor    INTEGER,                           -- RESULT only

  -- **CHANGED IN 0027:** no longer `REFERENCES instruments(symbol)` — the definition is the account's own, and the
  -- reference is the table constraint `symbol_is_defined_on_its_account` at the foot of this table.
  symbol                 TEXT,
  direction              TEXT,                     -- 'LONG' | 'SHORT'
  entry_price_scaled     INTEGER,                  -- scaled by the instrument's price_scale
  stop_price_scaled      INTEGER,
  target_price_scaled    INTEGER,
  volume_lots_hundredths INTEGER,                  -- 1 = 0.01 lot
  risk_input_mode        TEXT,                     -- 'MONEY' | 'PERCENT'
  risk_pct_bp            INTEGER,                  -- basis points; 100 = 1.00%
  balance_at_plan_minor  INTEGER,                  -- the derived balance, frozen on create

  plan_source       TEXT,
  from_plan_card_id TEXT REFERENCES cards(id) ON DELETE SET NULL,

  -- (0014) The #trade this #result settles. Many results to one trade (a partial close).
  settles_card_id   TEXT REFERENCES cards(id) ON DELETE SET NULL
  CONSTRAINT settles_only_on_a_result
  CHECK ( settles_card_id IS NULL OR kind = 'RESULT' ),

  sort_index    INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,

  deleted_at TEXT
  CHECK (
    deleted_at IS NULL OR (
      unixepoch(deleted_at) IS NOT NULL
      AND deleted_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]*'
      AND (deleted_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR deleted_at GLOB '*Z')
    )
  ),

  mt5_ticket TEXT
  CONSTRAINT mt5_ticket_is_namespaced
  CHECK ( mt5_ticket IS NULL OR (
       ( mt5_ticket GLOB 'ORDER:[1-9]*'
      OR mt5_ticket GLOB 'POSITION:[1-9]*'
      OR mt5_ticket GLOB 'DEAL:[1-9]*' )
   AND substr(mt5_ticket, instr(mt5_ticket, ':') + 1) NOT GLOB '*[^0-9]*' ) ),

  -- (0014) Widened from `kind = 'TRADE'`: a #result carries its exit deal's own figures.
  commission_minor INTEGER
  CONSTRAINT commission_only_on_a_trade
  CHECK ( commission_minor IS NULL OR kind IN ('TRADE','RESULT') ),

  swap_minor INTEGER
  CONSTRAINT swap_only_on_a_trade
  CHECK ( swap_minor IS NULL OR kind IN ('TRADE','RESULT') ),

  -- **WIDENED IN 0015** to BALANCE: a deposit carries the broker's stamp of its balance row.
  mt5_broker_time TEXT
  CONSTRAINT broker_time_only_on_a_trade
  CHECK ( mt5_broker_time IS NULL OR kind IN ('TRADE','RESULT','BALANCE') )
  CONSTRAINT broker_time_has_no_offset
  CHECK ( mt5_broker_time IS NULL OR
          mt5_broker_time GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]' ),

  -- **NEW IN 0015.** A deposit (+) or a withdrawal (−), in minor units — the BALANCE kind's only money. It moves
  -- the balance and never P/L (D-340), which is why it is not `profit_minor`/`loss_minor`.
  amount_minor INTEGER
  CONSTRAINT amount_only_on_a_balance
  CHECK ( amount_minor IS NULL OR kind = 'BALANCE' ), stop_source TEXT
  CONSTRAINT stop_source_only_on_a_trade
  CHECK (stop_source IS NULL OR kind = 'TRADE')
  CONSTRAINT stop_source_is_known
  CHECK (stop_source IS NULL OR stop_source IN ('ORDER', 'RECORDER', 'TERMINAL_LOG'))
  CONSTRAINT stop_source_has_its_stop
  CHECK (stop_source IS NULL OR stop_price_scaled IS NOT NULL), stop_set_broker_time TEXT
  CONSTRAINT stop_time_has_its_source
  CHECK ((stop_set_broker_time IS NULL) = (stop_source IS NULL))
  CONSTRAINT stop_time_has_no_offset
  CHECK ( stop_set_broker_time IS NULL OR
          stop_set_broker_time GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]' ), startup_stop_scaled INTEGER
  CONSTRAINT startup_stop_is_a_trade_price
  CHECK (startup_stop_scaled IS NULL OR (kind = 'TRADE' AND startup_stop_scaled > 0 AND symbol IS NOT NULL)), startup_target_scaled INTEGER
  CONSTRAINT startup_target_is_a_trade_price
  CHECK (startup_target_scaled IS NULL OR (kind = 'TRADE' AND startup_target_scaled > 0 AND symbol IS NOT NULL)), close_stop_scaled INTEGER
  CONSTRAINT close_stop_is_a_trade_price
  CHECK (close_stop_scaled IS NULL OR (kind = 'TRADE' AND close_stop_scaled > 0 AND symbol IS NOT NULL)), close_target_scaled INTEGER
  CONSTRAINT close_target_is_a_trade_price
  CHECK (close_target_scaled IS NULL OR (kind = 'TRADE' AND close_target_scaled > 0 AND symbol IS NOT NULL)), pyramid_id TEXT
  CONSTRAINT pyramid_only_on_a_trade
  CHECK ( pyramid_id IS NULL OR kind = 'TRADE' )
  CONSTRAINT pyramid_id_is_a_deal_ticket
  CHECK ( pyramid_id IS NULL OR (pyramid_id GLOB 'DEAL:[1-9]*' AND substr(pyramid_id, 6) NOT GLOB '*[^0-9]*' AND length(pyramid_id) <= 25) ), leg_index INTEGER
  CONSTRAINT leg_index_goes_with_its_pyramid
  CHECK ( (leg_index IS NULL) = (pyramid_id IS NULL) )
  CONSTRAINT leg_index_is_a_leg
  CHECK ( leg_index IS NULL OR (typeof(leg_index) = 'integer' AND leg_index BETWEEN 1 AND 99) ), setup_id TEXT
  CONSTRAINT setup_only_on_a_trade
  CHECK ( setup_id IS NULL OR kind = 'TRADE' )
  CONSTRAINT setup_id_is_an_id
  CHECK ( setup_id IS NULL OR (typeof(setup_id) = 'text' AND length(setup_id) BETWEEN 1 AND 40) ), checklist_answers TEXT
  CONSTRAINT checklist_only_on_a_trade
  CHECK ( checklist_answers IS NULL OR kind = 'TRADE' )
  CONSTRAINT checklist_is_a_json_object
  CHECK ( checklist_answers IS NULL OR (json_valid(checklist_answers) AND json_type(checklist_answers) = 'object' AND checklist_answers <> '{}') )
  CONSTRAINT checklist_has_its_setup
  CHECK ( checklist_answers IS NULL OR setup_id IS NOT NULL ), plan_adherence TEXT
  CONSTRAINT adherence_only_on_a_trade
  CHECK ( plan_adherence IS NULL OR kind = 'TRADE' )
  CONSTRAINT adherence_is_known
  CHECK ( plan_adherence IS NULL OR plan_adherence IN ('YES', 'PARTLY', 'NO') ), mistake_tags TEXT
  CONSTRAINT mistakes_only_on_a_trade
  CHECK ( mistake_tags IS NULL OR kind = 'TRADE' )
  CONSTRAINT mistakes_is_a_json_array
  CHECK ( mistake_tags IS NULL OR (json_valid(mistake_tags) AND json_type(mistake_tags) = 'array' AND json_array_length(mistake_tags) > 0) ), mt5_position_ticket TEXT
  CONSTRAINT position_ticket_only_on_a_trade
  CHECK ( mt5_position_ticket IS NULL OR kind = 'TRADE' )
  CONSTRAINT position_ticket_is_a_position
  CHECK ( mt5_position_ticket IS NULL OR (mt5_position_ticket GLOB 'POSITION:[1-9]*' AND substr(mt5_position_ticket, 10) NOT GLOB '*[^0-9]*' AND length(mt5_position_ticket) <= 29) ), exit_price_scaled INTEGER
  CONSTRAINT exit_price_only_on_a_result
  CHECK (exit_price_scaled IS NULL OR (kind = 'RESULT' AND exit_price_scaled > 0))
  CONSTRAINT exit_price_is_metatraders
  CHECK (exit_price_scaled IS NULL OR mt5_ticket IS NOT NULL), exit_price_scale INTEGER
  CONSTRAINT exit_price_has_its_scale
  CHECK ((exit_price_scale IS NULL) = (exit_price_scaled IS NULL))
  CONSTRAINT exit_price_scale_is_a_power_of_ten
  CHECK ( exit_price_scale IS NULL OR
          exit_price_scale IN (1, 10, 100, 1000, 10000, 100000, 1000000, 10000000, 100000000) ), exit_reason TEXT
  CONSTRAINT exit_reason_only_on_a_result
  CHECK (exit_reason IS NULL OR kind = 'RESULT')
  CONSTRAINT exit_reason_is_known
  CHECK (exit_reason IS NULL OR exit_reason IN ('STOP', 'TARGET', 'OTHER'))
  CONSTRAINT exit_reason_is_metatraders
  CHECK (exit_reason IS NULL OR mt5_ticket IS NOT NULL), author TEXT
  CONSTRAINT author_only_on_an_analysis_or_a_note
  CHECK (author IS NULL OR kind IN ('ANALYSIS', 'NOTE'))
  CONSTRAINT author_is_known
  CHECK (author IS NULL OR author = 'AI'), author_label TEXT
  CONSTRAINT author_label_names_an_ai
  CHECK (author_label IS NULL OR author IS NOT NULL)
  CONSTRAINT author_label_is_short
  CHECK ( author_label IS NULL OR
          ( length(author_label) BETWEEN 1 AND 24
            AND author_label NOT GLOB ' *' AND author_label NOT GLOB '* '
            -- `length()` stops counting at a NUL, so a label holding one could be longer than it measures.
            AND instr(author_label, char(0)) = 0 ) ), copied_from_account TEXT
  CONSTRAINT copied_from_only_on_an_analysis_or_a_note
  CHECK (copied_from_account IS NULL OR kind IN ('ANALYSIS', 'NOTE'))
  CONSTRAINT copied_from_account_is_named
  CHECK (copied_from_account IS NULL OR copied_from_account <> ''), copied_from_day TEXT
  CONSTRAINT copied_from_names_both
  CHECK ((copied_from_day IS NULL) = (copied_from_account IS NULL))
  CONSTRAINT copied_from_day_is_a_day
  CHECK (copied_from_day IS NULL OR copied_from_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'), mfe_price_scaled INTEGER
  CONSTRAINT excursion_only_on_a_trade
  CHECK (mfe_price_scaled IS NULL OR (kind = 'TRADE' AND mfe_price_scaled > 0))
  CONSTRAINT excursion_is_metatraders
  CHECK (mfe_price_scaled IS NULL OR mt5_ticket IS NOT NULL)
  CONSTRAINT excursion_has_its_symbol
  CHECK (mfe_price_scaled IS NULL OR symbol IS NOT NULL), mae_price_scaled INTEGER
  CONSTRAINT excursion_has_both_extremes
  CHECK ((mae_price_scaled IS NULL) = (mfe_price_scaled IS NULL))
  CONSTRAINT excursion_adverse_is_a_price
  CHECK (mae_price_scaled IS NULL OR mae_price_scaled > 0), avg_exit_price_scaled INTEGER
  CONSTRAINT excursion_has_its_average_exit
  CHECK ((avg_exit_price_scaled IS NULL) = (mfe_price_scaled IS NULL))
  CONSTRAINT excursion_average_exit_is_a_price
  CHECK (avg_exit_price_scaled IS NULL OR avg_exit_price_scaled > 0), excursion_timeframe TEXT
  CONSTRAINT excursion_has_its_timeframe
  CHECK ((excursion_timeframe IS NULL) = (mfe_price_scaled IS NULL))
  CONSTRAINT excursion_timeframe_is_known
  CHECK (excursion_timeframe IS NULL OR excursion_timeframe IN ('M1')),

  -- **CHANGED IN 0015:** 'BALANCE' added.
  CHECK (kind IN ('ANALYSIS','TRADE','RESULT','NOTE','PLAN','BALANCE')),
  CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),

  -- **NEW IN 0015.** A balance card always says how much, and never nothing.
  CONSTRAINT balance_has_an_amount
  CHECK ( kind <> 'BALANCE' OR (amount_minor IS NOT NULL AND amount_minor <> 0) ),

  -- The IS NOT NULL tests are load-bearing — `NULL >= 0` is NULL, and a CHECK only rejects a row
  -- when it evaluates to FALSE. See ARCHITECTURE.md D-018.
  CHECK ( (kind =  'RESULT' AND profit_minor IS NOT NULL AND loss_minor IS NOT NULL
                            AND profit_minor >= 0 AND loss_minor >= 0)
       OR (kind <> 'RESULT' AND profit_minor IS NULL AND loss_minor IS NULL) ),

  CHECK ( kind IN ('ANALYSIS','TRADE','PLAN') OR timeframe IS NULL ),

  CHECK ( kind IN ('TRADE','PLAN')
       OR ( symbol IS NULL AND direction IS NULL
            AND entry_price_scaled IS NULL AND stop_price_scaled IS NULL
            AND target_price_scaled IS NULL AND volume_lots_hundredths IS NULL
            AND risk_input_mode IS NULL AND risk_pct_bp IS NULL
            AND balance_at_plan_minor IS NULL ) ),

  CHECK ( direction       IS NULL OR direction       IN ('LONG','SHORT') ),
  CHECK ( risk_input_mode IS NULL OR risk_input_mode IN ('MONEY','PERCENT') ),

  CHECK ( entry_price_scaled     IS NULL OR entry_price_scaled     > 0 ),
  CHECK ( stop_price_scaled      IS NULL OR stop_price_scaled      > 0 ),
  CHECK ( target_price_scaled    IS NULL OR target_price_scaled    > 0 ),
  CHECK ( volume_lots_hundredths IS NULL OR volume_lots_hundredths > 0 ),
  CHECK ( risk_pct_bp            IS NULL OR risk_pct_bp            >= 0 ),

  -- (0003) A scaled integer with no instrument to scale it is not a price.
  CHECK ( ( entry_price_scaled IS NULL AND stop_price_scaled IS NULL
            AND target_price_scaled IS NULL AND volume_lots_hundredths IS NULL )
       OR symbol IS NOT NULL ),

  -- The stop is on the losing side, by definition of a stop. Skipped while any of the three is
  -- NULL, so a half-filled card is not refused for being half-filled.
  CHECK ( direction IS NULL OR entry_price_scaled IS NULL OR stop_price_scaled IS NULL
       OR (direction = 'LONG'  AND stop_price_scaled < entry_price_scaled)
       OR (direction = 'SHORT' AND stop_price_scaled > entry_price_scaled) ),

  CHECK ( plan_source IS NULL
       OR (kind = 'PLAN' AND plan_source IN ('PENDING_ORDER','OPEN_POSITION')) ),

  CHECK ( from_plan_card_id IS NULL OR kind = 'TRADE' ),

  -- **NEW IN 0027.** A card that names a symbol names one DEFINED ON ITS OWN ACCOUNT. Both columns, so the same
  -- symbol on two brokers is two definitions and a card can only ever be priced by its own. A card with no symbol
  -- holds NULL and is not checked (a composite key with a NULL in it references nothing).
  CONSTRAINT symbol_is_defined_on_its_account
  FOREIGN KEY (account_id, symbol) REFERENCES instruments(account_id, symbol)
);

-- Every column named on both sides — never a positional `SELECT *`. All 54 of them, each copied as it is.
INSERT INTO cards_new
 (id, account_id, day, kind, occurred_at, timeframe, body, profit_minor, loss_minor, symbol, direction,
   entry_price_scaled, stop_price_scaled, target_price_scaled, volume_lots_hundredths, risk_input_mode,
   risk_pct_bp, balance_at_plan_minor, plan_source, from_plan_card_id, settles_card_id, sort_index,
   created_at, updated_at, deleted_at, mt5_ticket, commission_minor, swap_minor, mt5_broker_time,
   amount_minor, stop_source, stop_set_broker_time, startup_stop_scaled, startup_target_scaled,
   close_stop_scaled, close_target_scaled, pyramid_id, leg_index, setup_id, checklist_answers,
   plan_adherence, mistake_tags, mt5_position_ticket, exit_price_scaled, exit_price_scale, exit_reason,
   author, author_label, copied_from_account, copied_from_day, mfe_price_scaled, mae_price_scaled,
   avg_exit_price_scaled, excursion_timeframe)
SELECT
  id, account_id, day, kind, occurred_at, timeframe, body, profit_minor, loss_minor, symbol, direction,
   entry_price_scaled, stop_price_scaled, target_price_scaled, volume_lots_hundredths, risk_input_mode,
   risk_pct_bp, balance_at_plan_minor, plan_source, from_plan_card_id, settles_card_id, sort_index,
   created_at, updated_at, deleted_at, mt5_ticket, commission_minor, swap_minor, mt5_broker_time,
   amount_minor, stop_source, stop_set_broker_time, startup_stop_scaled, startup_target_scaled,
   close_stop_scaled, close_target_scaled, pyramid_id, leg_index, setup_id, checklist_answers,
   plan_adherence, mistake_tags, mt5_position_ticket, exit_price_scaled, exit_price_scale, exit_reason,
   author, author_label, copied_from_account, copied_from_day, mfe_price_scaled, mae_price_scaled,
   avg_exit_price_scaled, excursion_timeframe
  FROM cards;

DROP TABLE cards;
ALTER TABLE cards_new RENAME TO cards;

-- Recreated, because `DROP TABLE` takes the table's indexes with it — silently. Each exactly as 0015 left it.
CREATE INDEX idx_cards_account_day ON cards(account_id, day, sort_index);
CREATE INDEX idx_cards_from_plan ON cards(from_plan_card_id);
CREATE UNIQUE INDEX idx_cards_ticket ON cards(account_id, kind, mt5_ticket)
  WHERE mt5_ticket IS NOT NULL
    AND deleted_at IS NULL;
CREATE INDEX idx_cards_settles ON cards(settles_card_id);

-- The composite reference above is looked up by `(account_id, symbol)`; the primary key of `instruments` is that
-- index. The child side gets its own, so deleting an account does not scan `cards` once per definition.
CREATE INDEX idx_cards_definition ON cards(account_id, symbol) WHERE symbol IS NOT NULL;
