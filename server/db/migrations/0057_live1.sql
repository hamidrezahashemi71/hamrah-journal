-- 0057 — the #live card, and one card drawn under another (LIVE-1 and its AMENDMENT A, 2026-11-03).
--
-- WHY. On 2026-11-02 he annotated his OPEN #trade at 14:21 — a comment, a risk correction, a chart — and the day's
-- feed showed nothing new: the edit history kept it, the day did not tell it. A #live card is that moment as a row of
-- the feed, drawn under its trade (owner's rulings of 2026-11-02 14:35). And any card he drags UP onto an older one is
-- drawn under it the same way (AMENDMENT A) — #live is one, automatic, user of that one structure.
--
-- WHAT CHANGES, AND ONLY THIS:
--   1. The `kind` CHECK gains 'LIVE'. SQLite cannot alter a CHECK, so `cards` is rebuilt — 0015's template, as 0027,
--      0029 and 0030 used it, the DDL copied from `sqlite_master` as 0056 left it and changed in the lines marked 0057.
--   2. Three columns are added in the same rebuild, each NULL on every existing row:
--        live_of_card_id      the #trade a #live annotates; on a #live always and only; CASCADE
--        live_revision_id     that trade's revision the #live was born from; SET NULL
--        attached_to_card_id  the card this one is drawn under; SET NULL; a #live only under its own trade
--   3. Three indexes, one on each.
--
-- WHAT A CARD KEEPS. All 72 columns of every card are copied as they are, each named on both sides. No value is
-- changed, no row is added or removed, and no other table is touched: the fifteen tables that point at `cards(id)`
-- name the table, not its storage, and find the rebuilt one under the same name (create → copy → drop → rename, never
-- a rename of the old table first — D-085). Every other column, CHECK, foreign key and index is as 0056 left it.
--
-- NOT STORED: whether a #live is still his draft (P5). "Untouched" is read from its history — no revision by him
-- after its birth — as every other derived state is (D-003).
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
  CHECK ( analysis_card_id IS NULL OR analysis_card_id <> id ), starred INTEGER NOT NULL DEFAULT 0
  CONSTRAINT card_starred_is_a_flag
  CHECK ( starred IN (0, 1) ), entry_type TEXT DEFAULT NULL
  CONSTRAINT entry_type_only_on_a_plan
  CHECK ( entry_type IS NULL OR kind = 'PLAN' )
  CONSTRAINT entry_type_is_known
  CHECK ( entry_type IS NULL OR entry_type IN ('SP2L_E1', 'SP2L_E2', 'FIRST_TOUCH', 'SECOND_ENTRY', 'BREAKOUT_PULLBACK',
                                               'BREAK_TEST', 'FAILED_BREAKOUT', 'OTHER') ), exit_why TEXT DEFAULT NULL
  CONSTRAINT exit_why_only_on_a_result
  CHECK ( exit_why IS NULL OR kind = 'RESULT' )
  CONSTRAINT exit_why_is_known
  CHECK ( exit_why IS NULL OR exit_why IN ('TARGET', 'STOP', 'BE_STOP', 'PARTIAL', 'RULE_SIGNAL', 'TIME_STOP', 'NEWS',
                                           'FEAR', 'OTHER') ), missed_at TEXT DEFAULT NULL
  CONSTRAINT missed_only_on_a_plan
  CHECK ( missed_at IS NULL OR kind = 'PLAN' )
  CONSTRAINT missed_at_is_utc
  CHECK ( missed_at IS NULL OR (unixepoch(missed_at) IS NOT NULL AND missed_at GLOB '*Z') ), hypo_outcome TEXT DEFAULT NULL
  CONSTRAINT hypo_only_on_a_missed_plan
  CHECK ( hypo_outcome IS NULL OR missed_at IS NOT NULL )
  CONSTRAINT hypo_outcome_is_known
  CHECK ( hypo_outcome IS NULL OR hypo_outcome IN ('TARGET', 'STOP', 'NEITHER', 'AMBIGUOUS') ), hypo_at TEXT DEFAULT NULL
  CONSTRAINT hypo_at_goes_with_its_outcome
  CHECK ( (hypo_at IS NULL) = (hypo_outcome IS NULL) )
  CONSTRAINT hypo_at_is_utc
  CHECK ( hypo_at IS NULL OR (unixepoch(hypo_at) IS NOT NULL AND hypo_at GLOB '*Z') ), grade TEXT DEFAULT NULL
  CONSTRAINT grade_only_on_a_plan_or_trade
  CHECK ( grade IS NULL OR kind IN ('PLAN', 'TRADE') )
  CONSTRAINT grade_is_known
  CHECK ( grade IS NULL OR grade IN ('A', 'B', 'C') ), plan_sources TEXT DEFAULT NULL
  CONSTRAINT plan_sources_only_on_a_plan
  CHECK ( plan_sources IS NULL OR kind = 'PLAN' )
  CONSTRAINT plan_sources_is_an_object
  CHECK ( plan_sources IS NULL OR (json_valid(plan_sources) AND json_type(plan_sources) = 'object') ), invalidation_kind TEXT DEFAULT NULL
  CONSTRAINT invalidation_only_on_a_plan
  CHECK ( invalidation_kind IS NULL OR kind = 'PLAN' )
  CONSTRAINT invalidation_kind_is_known
  CHECK ( invalidation_kind IS NULL OR invalidation_kind IN ('M5_CLOSE_BEYOND', 'TRADES_BEYOND') ), invalidation_level_scaled INTEGER DEFAULT NULL
  CONSTRAINT invalidation_level_goes_with_its_kind
  CHECK ( (invalidation_level_scaled IS NULL) = (invalidation_kind IS NULL) )
  CONSTRAINT invalidation_level_is_a_price
  CHECK ( invalidation_level_scaled IS NULL OR (typeof(invalidation_level_scaled) = 'integer' AND invalidation_level_scaled > 0) ), at_1r_action TEXT DEFAULT NULL
  CONSTRAINT at_1r_only_on_a_plan
  CHECK ( at_1r_action IS NULL OR kind = 'PLAN' )
  CONSTRAINT at_1r_action_is_known
  CHECK ( at_1r_action IS NULL OR at_1r_action IN ('BREAKEVEN', 'PARTIAL_BREAKEVEN') ), leg2_condition TEXT DEFAULT NULL
  CONSTRAINT leg2_only_on_a_plan
  CHECK ( leg2_condition IS NULL OR kind = 'PLAN' )
  CONSTRAINT leg2_condition_is_known
  CHECK ( leg2_condition IS NULL OR leg2_condition IN ('FRESH_M5_SIGNAL', 'NONE') ), exit_by_minute INTEGER DEFAULT NULL
  CONSTRAINT exit_by_only_on_a_plan
  CHECK ( exit_by_minute IS NULL OR kind = 'PLAN' )
  CONSTRAINT exit_by_is_a_minute_of_the_day
  CHECK ( exit_by_minute IS NULL OR (typeof(exit_by_minute) = 'integer' AND exit_by_minute BETWEEN 0 AND 1439) ), analysis_symbol TEXT DEFAULT NULL
  CONSTRAINT analysis_symbol_only_on_an_analysis
  CHECK ( analysis_symbol IS NULL OR kind = 'ANALYSIS' )
  CONSTRAINT analysis_symbol_is_a_symbol
  CHECK ( analysis_symbol IS NULL OR (typeof(analysis_symbol) = 'text' AND length(analysis_symbol) BETWEEN 3 AND 12 AND analysis_symbol NOT GLOB '*[^A-Z0-9]*') ),

  -- **NEW IN 0057 (LIVE-1).** The #trade a #live card annotates — set when he edits an OPEN #trade by hand, and on a
  -- #live only, always (`live_of_is_on_a_live_exactly`). CASCADE: a #live is a moment of its trade and nothing without
  -- it; SET NULL would break that CHECK. That the card it names is a #trade of the same account is a rule about
  -- ANOTHER row, which a constraint on this one cannot see — the repository writes it from the trade it edits, and a
  -- restore's pre-flight refuses a file that says otherwise.
  live_of_card_id TEXT REFERENCES cards(id) ON DELETE CASCADE
  CONSTRAINT live_of_is_on_a_live_exactly
  CHECK ( (kind = 'LIVE') = (live_of_card_id IS NOT NULL) )
  CONSTRAINT live_of_is_another_card
  CHECK ( live_of_card_id IS NULL OR live_of_card_id <> id ),

  -- **NEW IN 0057.** The revision of that #trade the #live was born from (FIELD-1E's event: what he typed, changed and
  -- pasted). SET NULL, and NULL allowed, because missing history never refuses a restore (D-605): a #live put back
  -- without its revision keeps its own text.
  live_revision_id INTEGER REFERENCES card_revisions(id) ON DELETE SET NULL
  CONSTRAINT live_revision_only_on_a_live
  CHECK ( live_revision_id IS NULL OR kind = 'LIVE' ),

  -- **NEW IN 0057 (AMENDMENT A).** The card this one is drawn under — the one nesting structure, his drag or a #live's
  -- birth. SET NULL: a card he attached survives its parent's permanent delete. A #live nests under its own trade or
  -- nowhere. Upward only, same account and day, and no cycle are rules about other rows (`attachRefusal`).
  attached_to_card_id TEXT REFERENCES cards(id) ON DELETE SET NULL
  CONSTRAINT attached_to_another_card
  CHECK ( attached_to_card_id IS NULL OR attached_to_card_id <> id )
  CONSTRAINT live_nests_only_under_its_trade
  CHECK ( kind <> 'LIVE' OR attached_to_card_id IS NULL OR attached_to_card_id = live_of_card_id ),

  -- **CHANGED IN 0057:** 'LIVE' added (0015 added 'BALANCE').
  CHECK (kind IN ('ANALYSIS','TRADE','RESULT','NOTE','PLAN','BALANCE','LIVE')),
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

-- Every column named on both sides — never a positional `SELECT *`. All 72, copied as they are; the three new columns
-- are not named, so each takes its default, NULL.
INSERT INTO cards_new
  (
   id, account_id, day, kind, occurred_at, timeframe, body, profit_minor, loss_minor, symbol, direction,
   entry_price_scaled, stop_price_scaled, target_price_scaled, volume_lots_hundredths, risk_input_mode, risk_pct_bp,
   balance_at_plan_minor, plan_source, from_plan_card_id, settles_card_id, sort_index, created_at, updated_at,
   deleted_at, mt5_ticket, commission_minor, swap_minor, mt5_broker_time, amount_minor, stop_source,
   stop_set_broker_time, startup_stop_scaled, startup_target_scaled, close_stop_scaled, close_target_scaled,
   pyramid_id, leg_index, setup_id, checklist_answers, plan_adherence, mistake_tags, mt5_position_ticket,
   exit_price_scaled, exit_price_scale, exit_reason, author, author_source_id, copied_from_account, copied_from_day,
   mfe_price_scaled, mae_price_scaled, avg_exit_price_scaled, excursion_timeframe, closed_volume_lots_hundredths,
   scenario_group_id, scenario_label, analysis_card_id, starred, entry_type, exit_why, missed_at, hypo_outcome,
   hypo_at, grade, plan_sources, invalidation_kind, invalidation_level_scaled, at_1r_action, leg2_condition,
   exit_by_minute, analysis_symbol
  )
SELECT
   id, account_id, day, kind, occurred_at, timeframe, body, profit_minor, loss_minor, symbol, direction,
   entry_price_scaled, stop_price_scaled, target_price_scaled, volume_lots_hundredths, risk_input_mode, risk_pct_bp,
   balance_at_plan_minor, plan_source, from_plan_card_id, settles_card_id, sort_index, created_at, updated_at,
   deleted_at, mt5_ticket, commission_minor, swap_minor, mt5_broker_time, amount_minor, stop_source,
   stop_set_broker_time, startup_stop_scaled, startup_target_scaled, close_stop_scaled, close_target_scaled,
   pyramid_id, leg_index, setup_id, checklist_answers, plan_adherence, mistake_tags, mt5_position_ticket,
   exit_price_scaled, exit_price_scale, exit_reason, author, author_source_id, copied_from_account, copied_from_day,
   mfe_price_scaled, mae_price_scaled, avg_exit_price_scaled, excursion_timeframe, closed_volume_lots_hundredths,
   scenario_group_id, scenario_label, analysis_card_id, starred, entry_type, exit_why, missed_at, hypo_outcome,
   hypo_at, grade, plan_sources, invalidation_kind, invalidation_level_scaled, at_1r_action, leg2_condition,
   exit_by_minute, analysis_symbol
  FROM cards;

DROP TABLE cards;
ALTER TABLE cards_new RENAME TO cards;

-- Recreated, because `DROP TABLE` takes the table's indexes with it — silently. Each exactly as 0056 left it.
CREATE INDEX idx_cards_account_day ON cards(account_id, day, sort_index);
CREATE INDEX idx_cards_analysis ON cards(analysis_card_id) WHERE analysis_card_id IS NOT NULL;
CREATE INDEX idx_cards_author_source ON cards(author_source_id) WHERE author_source_id IS NOT NULL;
CREATE INDEX idx_cards_definition ON cards(account_id, symbol) WHERE symbol IS NOT NULL;
CREATE INDEX idx_cards_from_plan ON cards(from_plan_card_id);
CREATE INDEX idx_cards_scenario_group ON cards(scenario_group_id) WHERE scenario_group_id IS NOT NULL;
CREATE INDEX idx_cards_settles ON cards(settles_card_id);
CREATE INDEX idx_cards_setup ON cards(setup_id) WHERE setup_id IS NOT NULL;
CREATE UNIQUE INDEX idx_cards_ticket ON cards(account_id, kind, mt5_ticket)
  WHERE mt5_ticket IS NOT NULL
    AND deleted_at IS NULL;

-- New: the three links, each read from its target's side (a trade's #live cards, a revision's #live, a card's children).
CREATE INDEX idx_cards_live_of ON cards(live_of_card_id) WHERE live_of_card_id IS NOT NULL;
CREATE INDEX idx_cards_live_revision ON cards(live_revision_id) WHERE live_revision_id IS NOT NULL;
CREATE INDEX idx_cards_attached_to ON cards(attached_to_card_id) WHERE attached_to_card_id IS NOT NULL;
