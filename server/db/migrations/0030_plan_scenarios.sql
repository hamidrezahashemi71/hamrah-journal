-- 0030 — a #plan names its setup, may be one of several either/or alternatives, and may say which #analysis it
-- was drawn from (PLAN-1, 2026-10-13).
--
-- WHY. He sizes a position in the calculator and turns it into a #plan; one read of the chart often yields two
-- alternatives ("sell high" / "buy the pullback") of which only one will be taken. Until now the journal could not
-- say they belong together, counted both as risk, and kept the setup for the #trade alone.
--
-- WHAT CHANGES, AND ONLY THIS:
--   1. `setup_only_on_a_trade` becomes `setup_on_a_trade_or_a_plan`. SQLite cannot alter a CHECK, so `cards` is
--      rebuilt — 0015's template, as 0027 and 0029 used it.
--   2. Three columns are added in the same rebuild, each NULL on every existing row:
--        scenario_group_id  the group the alternatives share (a UUID; no table behind it)
--        scenario_label     his name for the alternative, one line of 1 to 60 characters
--        analysis_card_id   the #analysis the plan was drawn from; SET NULL when that card is destroyed
--      All three are a #plan's only, each by a named CHECK.
--   3. One index, on the group.
--
-- WHAT A CARD KEEPS. All 55 columns of every card are copied as they are, each named on both sides. No value is
-- changed, no row is added or removed, and no other table is touched. Every other column, CHECK, foreign key and
-- index is as 0029 left it.
--
-- NOT STORED: what has become of an alternative. "Open", "filled", "closed" and "not taken — the other one was
-- filled" are derived on every read from the trade recorded from a plan and from `plan_closures`, as "open" always
-- was (`open-plans.ts`). A status column would be a second source of truth (D-003).
--
-- NO TRIGGER, for 0029's reason (its §5): a trigger that names `cards` breaks every later rebuild of `cards`.
--
-- Applied to his journal only by `pnpm db:migrate`, which takes a full image of the database first (D-261b, D-294).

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
  -- **CHANGED IN 0030.** Was `setup_only_on_a_trade` (`kind = 'TRADE'`): a #plan may name the setup he means to
  -- take it with (PLAN-1, owner's ruling 2026-10-13). The checklist, the adherence and the mistakes below are
  -- answers about an execution and stay a trade's alone.
  CONSTRAINT setup_on_a_trade_or_a_plan
  CHECK ( setup_id IS NULL OR kind IN ('TRADE','PLAN') )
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
  CHECK (author IS NULL OR author = 'AI'), author_source_id TEXT
  -- (0029) The id of a row of `ai_sources`. Optional: `AI` with no source named stays a legal card.
  CONSTRAINT author_source_names_an_ai
  CHECK (author_source_id IS NULL OR author IS NOT NULL), copied_from_account TEXT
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
  CHECK (excursion_timeframe IS NULL OR excursion_timeframe IN ('M1')), closed_volume_lots_hundredths INTEGER
  CONSTRAINT closed_volume_only_on_a_result
  CHECK (closed_volume_lots_hundredths IS NULL OR (kind = 'RESULT' AND closed_volume_lots_hundredths > 0))
  CONSTRAINT closed_volume_is_metatraders
  CHECK (closed_volume_lots_hundredths IS NULL OR mt5_ticket IS NOT NULL),

  -- **NEW IN 0030.** The either/or group a #plan is an alternative in: a UUID the alternatives share. There is no
  -- table behind it — nothing is known about a group that is not known about its plans. NULL for a plan that
  -- stands alone, which is every plan written before 0030. Written only by the scenario route.
  scenario_group_id TEXT
  CONSTRAINT scenario_group_only_on_a_plan
  CHECK ( scenario_group_id IS NULL OR kind = 'PLAN' )
  CONSTRAINT scenario_group_is_an_id
  CHECK ( scenario_group_id IS NULL OR (typeof(scenario_group_id) = 'text' AND length(scenario_group_id) = 36) ),

  -- **NEW IN 0030.** His own name for the alternative ("Sell high"): one line of 1 to 60 characters, no space at
  -- either end (so a name of only spaces is no name), no NUL, and neither kind of line break.
  scenario_label TEXT
  CONSTRAINT scenario_label_only_on_a_plan
  CHECK ( scenario_label IS NULL OR kind = 'PLAN' )
  CONSTRAINT scenario_label_is_a_line
  CHECK ( scenario_label IS NULL OR ( typeof(scenario_label) = 'text' AND length(scenario_label) BETWEEN 1 AND 60
          AND scenario_label NOT GLOB ' *' AND scenario_label NOT GLOB '* '
          AND instr(scenario_label, char(0)) = 0 AND instr(scenario_label, char(10)) = 0
          AND instr(scenario_label, char(13)) = 0 ) ),

  -- **NEW IN 0030.** The #analysis a #plan was drawn from. SET NULL on a permanent delete of the analysis, as the
  -- other two links are: the plan stands on its own. That the card it names is an analysis of the same account is
  -- a rule about ANOTHER row, which a constraint on this one cannot see — `drawnLinkRefusal`, asked before every
  -- write and every restore.
  analysis_card_id TEXT REFERENCES cards(id) ON DELETE SET NULL
  CONSTRAINT analysis_only_on_a_plan
  CHECK ( analysis_card_id IS NULL OR kind = 'PLAN' )
  CONSTRAINT analysis_is_another_card
  CHECK ( analysis_card_id IS NULL OR analysis_card_id <> id ),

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

  CHECK ( from_plan_card_id IS NULL OR kind = 'TRADE' )
,

  -- (0027) A card that names a symbol names one DEFINED ON ITS OWN ACCOUNT. Both columns, so the same
  -- symbol on two brokers is two definitions and a card can only ever be priced by its own. A card with no symbol
  -- holds NULL and is not checked (a composite key with a NULL in it references nothing).
  CONSTRAINT symbol_is_defined_on_its_account
  FOREIGN KEY (account_id, symbol) REFERENCES instruments(account_id, symbol),

  -- (0029) A card's setup is a row of `setups`, and the AI it names a row of `ai_sources`. No action on
  -- delete, which in SQLite refuses the delete: a setup or a source a card names — a deleted card too — cannot be
  -- removed from under it. That is the owner's rule ("in use cannot be deleted"), held by the table.
  CONSTRAINT setup_is_one_of_the_setups
  FOREIGN KEY (setup_id) REFERENCES setups(id),
  CONSTRAINT author_source_is_one_of_the_sources
  FOREIGN KEY (author_source_id) REFERENCES ai_sources(id)
);

-- Every column named on both sides — never a positional `SELECT *`. All 55, copied as they are; the three new columns
-- are not named, so each takes its default, NULL.
INSERT INTO cards_new
  (
   id, account_id, day, kind, occurred_at, timeframe, body, profit_minor, loss_minor, symbol, direction,
   entry_price_scaled, stop_price_scaled, target_price_scaled, volume_lots_hundredths, risk_input_mode,
   risk_pct_bp, balance_at_plan_minor, plan_source, from_plan_card_id, settles_card_id, sort_index, created_at,
   updated_at, deleted_at, mt5_ticket, commission_minor, swap_minor, mt5_broker_time, amount_minor,
   stop_source, stop_set_broker_time, startup_stop_scaled, startup_target_scaled, close_stop_scaled,
   close_target_scaled, pyramid_id, leg_index, setup_id, checklist_answers, plan_adherence, mistake_tags,
   mt5_position_ticket, exit_price_scaled, exit_price_scale, exit_reason, author, author_source_id,
   copied_from_account, copied_from_day, mfe_price_scaled, mae_price_scaled, avg_exit_price_scaled,
   excursion_timeframe, closed_volume_lots_hundredths
  )
SELECT
   id, account_id, day, kind, occurred_at, timeframe, body, profit_minor, loss_minor, symbol, direction,
   entry_price_scaled, stop_price_scaled, target_price_scaled, volume_lots_hundredths, risk_input_mode,
   risk_pct_bp, balance_at_plan_minor, plan_source, from_plan_card_id, settles_card_id, sort_index, created_at,
   updated_at, deleted_at, mt5_ticket, commission_minor, swap_minor, mt5_broker_time, amount_minor,
   stop_source, stop_set_broker_time, startup_stop_scaled, startup_target_scaled, close_stop_scaled,
   close_target_scaled, pyramid_id, leg_index, setup_id, checklist_answers, plan_adherence, mistake_tags,
   mt5_position_ticket, exit_price_scaled, exit_price_scale, exit_reason, author, author_source_id,
   copied_from_account, copied_from_day, mfe_price_scaled, mae_price_scaled, avg_exit_price_scaled,
   excursion_timeframe, closed_volume_lots_hundredths
  FROM cards;

DROP TABLE cards;
ALTER TABLE cards_new RENAME TO cards;

-- Recreated, because `DROP TABLE` takes the table's indexes with it — silently. Each exactly as 0029 left it.
CREATE INDEX idx_cards_account_day ON cards(account_id, day, sort_index);
CREATE INDEX idx_cards_from_plan ON cards(from_plan_card_id);
CREATE UNIQUE INDEX idx_cards_ticket ON cards(account_id, kind, mt5_ticket)
  WHERE mt5_ticket IS NOT NULL
    AND deleted_at IS NULL;
CREATE INDEX idx_cards_settles ON cards(settles_card_id);
CREATE INDEX idx_cards_definition ON cards(account_id, symbol) WHERE symbol IS NOT NULL;
CREATE INDEX idx_cards_setup ON cards(setup_id) WHERE setup_id IS NOT NULL;
CREATE INDEX idx_cards_author_source ON cards(author_source_id) WHERE author_source_id IS NOT NULL;

-- New: "which plans are alternatives to this one?" is asked for every grouped plan a day shows, and "which card did a
-- destroyed analysis leave behind?" by the foreign key's SET NULL — neither should scan `cards`.
CREATE INDEX idx_cards_scenario_group ON cards(scenario_group_id) WHERE scenario_group_id IS NOT NULL;
CREATE INDEX idx_cards_analysis ON cards(analysis_card_id) WHERE analysis_card_id IS NOT NULL;
