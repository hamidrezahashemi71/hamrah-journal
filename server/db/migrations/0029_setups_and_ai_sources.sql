-- 0029 — setups and AI sources become rows he edits (session SET-1, D-505 …).
--
-- Migrations are APPEND-ONLY. Never edit this file once it has run anywhere; add a new numbered file instead.
--
-- WHY. Until now a setup was an entry in a code registry (`shared/setups`, D-450: "no table and no settings screen")
-- and the AI that wrote an #analysis or a #note was a name typed on each card (`author_label`, 0025). The owner
-- reversed the first for setups and AI sources only (2026-10-12): he defines his setups himself, on a Settings page,
-- and the statistics that come next group by a setup-VERSION id and an AI-SOURCE id — never by text. Mistake tags stay
-- in code.
--
-- WHAT CHANGES, and nothing else:
--
--   1. `setups`: one row per VERSION of a setup. The registry's two entries become rows with THE SAME IDS —
--      `SP2L@1.0` and `NONE` — so every card that names one names the same thing after this file as before it.
--   2. `setup_checklist_items`: a version's entry checklist, in order, in his words. SP2L v1.0's eight items keep
--      their ids `1` … `8` — the keys his cards' `checklist_answers` already hold — and take the approved Farsi
--      wording (FARSI_COPY_REVIEW §48; owner's ruling, D-507: one wording per item, the Farsi one).
--   3. `ai_sources`: the AIs a card may name. Seeded `Claude` and `ChatGPT`; every other label already on a card
--      becomes a source of its own, so nothing is lost.
--   4. `cards` is rebuilt (0015's and 0027's template) for two things SQLite cannot ALTER: `setup_id` becomes a real
--      reference to `setups`, and `author_label` is replaced by `author_source_id`, a reference to `ai_sources`.
--      Every other column, CHECK and index is as 0028 left it.
--
-- WHAT A CARD KEEPS. `setup_id`, `checklist_answers`, `plan_adherence`, `mistake_tags` and every other column are
-- copied as they are. `author` is copied as it is. `author_label` is mapped onto the list WITHOUT REGARD TO CASE
-- (`claude` → the source named `Claude`), and a card whose AI had no name still has none.
-- `migrate-settings-tables.integration.test.ts` holds each of those, and that nothing else moved.
--
-- IDS ARE FOR GOOD. A setup's id and a source's id never change once written (D-450's rule, kept — no statement
-- updates one): the statistics group by them. Renaming a source is an UPDATE of its one `name`; "a new version" is a new row.
--
-- THE RUNNER turns foreign keys off outside the transaction and runs `foreign_key_check` inside it (`migrate.ts`),
-- so no cascade fires on the DROP and a card left naming a setup or a source that is not there rolls the whole file
-- back.
--
-- Applied to his journal only by `pnpm db:migrate` (D-294), which takes the pre-migration image first (D-261b).

-- ## 1. `setups`: one row per version

CREATE TABLE setups (
  id            TEXT PRIMARY KEY
  CONSTRAINT setup_row_id_is_an_id
  CHECK (typeof(id) = 'text' AND length(id) BETWEEN 1 AND 40),

  -- The name as he writes it, and the version beside it: `SP2L` and `1.0`, shown as `SP2L v1.0`. Both NULL on the one
  -- row that is not a setup — "no setup (discretionary)", whose words are the app's, in both languages.
  name          TEXT
  CONSTRAINT setup_name_is_short
  CHECK ( name IS NULL OR
          ( length(name) BETWEEN 1 AND 24 AND name NOT GLOB ' *' AND name NOT GLOB '* ' AND instr(name, char(0)) = 0 ) ),
  version       TEXT
  CONSTRAINT setup_version_is_short
  CHECK ( version IS NULL OR
          ( length(version) BETWEEN 1 AND 12 AND version NOT GLOB ' *' AND version NOT GLOB '* ' AND instr(version, char(0)) = 0 ) ),

  -- His own note on it. The one thing about a version that may be corrected after a card names it.
  description   TEXT NOT NULL DEFAULT ''
  CONSTRAINT setup_description_is_short
  CHECK (length(description) <= 280 AND instr(description, char(0)) = 0),

  -- The setup fixes its own exits, so a first leg under the account's minimum R:R is information, not a warning (D-454).
  own_exit_plan INTEGER NOT NULL
  CONSTRAINT own_exit_plan_is_yes_or_no
  CHECK (own_exit_plan IN (0, 1)),

  -- NULL while he trades it. Retired: it leaves every picker and stays readable on the cards that name it.
  retired_at    TEXT,
  created_at    TEXT NOT NULL,      -- ISO-8601 with offset
  updated_at    TEXT NOT NULL,

  -- "No setup" is built in: exactly the row `NONE`, with no name, no version, no exit plan — and never retired.
  CONSTRAINT only_no_setup_is_unnamed
  CHECK ((id = 'NONE') = (name IS NULL)),
  CONSTRAINT name_and_version_go_together
  CHECK ((name IS NULL) = (version IS NULL)),
  CONSTRAINT no_setup_is_never_retired
  CHECK (id <> 'NONE' OR (retired_at IS NULL AND own_exit_plan = 0))
);

-- One row per name and version, without regard to case: `sp2l v1.0` is not a second SP2L v1.0.
CREATE UNIQUE INDEX idx_setups_name_version ON setups(name COLLATE NOCASE, version COLLATE NOCASE) WHERE name IS NOT NULL;

INSERT INTO setups (id, name, version, description, own_exit_plan, retired_at, created_at, updated_at) VALUES
  -- `SP2L_CHECKLIST_v1.md`, locked 2026-10-06: items 1–8 are the entry checklist; 9–17 are execution and exit.
  ('SP2L@1.0', 'SP2L', '1.0', '', 1, NULL, '2026-10-12T00:00:00+03:30', '2026-10-12T00:00:00+03:30'),
  ('NONE', NULL, NULL, '', 0, NULL, '2026-10-12T00:00:00+03:30', '2026-10-12T00:00:00+03:30');

-- ## 2. `setup_checklist_items`: a version's entry checklist

CREATE TABLE setup_checklist_items (
  setup_id TEXT NOT NULL REFERENCES setups(id) ON DELETE CASCADE,

  -- The key a card's `checklist_answers` holds for this item. Never reused within a version, and kept by an item that
  -- is carried into the next version — so the same question can be followed across versions.
  item_id  TEXT NOT NULL
  CONSTRAINT checklist_item_id_is_a_key
  CHECK (length(item_id) BETWEEN 1 AND 8 AND item_id NOT GLOB '*[^0-9a-z]*'),

  -- Where it stands in the list, from 0.
  position INTEGER NOT NULL
  CONSTRAINT checklist_position_is_a_place
  CHECK (typeof(position) = 'integer' AND position BETWEEN 0 AND 98),

  -- What he reads and ticks: one wording, his own, written to read for a long and a short alike.
  wording  TEXT NOT NULL
  CONSTRAINT checklist_wording_is_a_line
  CHECK ( length(wording) BETWEEN 1 AND 120 AND wording NOT GLOB ' *' AND wording NOT GLOB '* '
          AND instr(wording, char(0)) = 0 AND instr(wording, char(10)) = 0 ),

  PRIMARY KEY (setup_id, item_id),
  CONSTRAINT checklist_has_one_item_per_place
  UNIQUE (setup_id, position)
);

INSERT INTO setup_checklist_items (setup_id, item_id, position, wording) VALUES
  ('SP2L@1.0', '1', 0, 'روند M15 هم‌جهت است'),
  ('SP2L@1.0', '2', 1, 'EGAP نیست'),
  ('SP2L@1.0', '3', 2, 'داخل پنجرهٔ زمانی (09:30 تا 12:00 نیویورک)'),
  ('SP2L@1.0', '4', 3, 'بیس وجود دارد'),
  ('SP2L@1.0', '5', 4, 'اسپایک حداکثر 3 کندل'),
  ('SP2L@1.0', '6', 5, 'کندل بریک‌اوت بیرون از بیس بسته شد'),
  ('SP2L@1.0', '7', 6, 'بدنهٔ کندل Follow-through کاملاً بیرون از بیس است'),
  ('SP2L@1.0', '8', 7, 'FVG وجود دارد');

-- ## 3. `ai_sources`: the AIs a card may name

CREATE TABLE ai_sources (
  id         TEXT PRIMARY KEY
  CONSTRAINT ai_source_id_is_an_id
  CHECK (typeof(id) = 'text' AND length(id) = 36),

  -- 0025's rule for a label, word for word, now said once: 1 to 24 characters, no space at either end, no NUL.
  -- NOCASE on the column, so the uniqueness below and every lookup by name ignore case.
  name       TEXT NOT NULL COLLATE NOCASE
  CONSTRAINT ai_source_name_is_short
  CHECK ( length(name) BETWEEN 1 AND 24 AND name NOT GLOB ' *' AND name NOT GLOB '* ' AND instr(name, char(0)) = 0 ),

  -- Hidden: it leaves the select and stays on the cards that name it. A source in use is never deleted, only hidden.
  hidden     INTEGER NOT NULL DEFAULT 0
  CONSTRAINT ai_source_hidden_is_yes_or_no
  CHECK (hidden IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,

  CONSTRAINT ai_source_name_is_used_once
  UNIQUE (name)
);

INSERT INTO ai_sources (id, name, hidden, created_at, updated_at) VALUES
  ('a15c0000-0000-4000-8000-000000000001', 'Claude', 0, '2026-10-12T00:00:00+03:30', '2026-10-12T00:00:00+03:30'),
  ('a15c0000-0000-4000-8000-000000000002', 'ChatGPT', 0, '2026-10-12T00:00:00+03:30', '2026-10-12T00:00:00+03:30');

-- Every other label a card holds becomes a source of its own, once — spellings that differ only in case are one
-- source, named as the oldest card that holds it spelled it. The id is a random UUID (version 4), as the app's are.
INSERT INTO ai_sources (id, name, hidden, created_at, updated_at)
SELECT lower( hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-'
              || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)) ),
       first.author_label, 0, '2026-10-12T00:00:00+03:30', '2026-10-12T00:00:00+03:30'
  FROM cards AS first
 WHERE first.author_label IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM ai_sources s WHERE s.name = first.author_label COLLATE NOCASE)
   -- …and it is the oldest card with that label, however it is cased: one row per label.
   AND NOT EXISTS ( SELECT 1 FROM cards AS older
                     WHERE older.author_label = first.author_label COLLATE NOCASE
                       AND (older.created_at < first.created_at OR (older.created_at = first.created_at AND older.id < first.id)) );

-- ## 4. `cards` rebuilt: the setup and the AI source are references
--
-- 0015's template, as 0027 used it: `cards_new`, every column named on both sides, `DROP`, `RENAME`, every index
-- recreated. The DDL below is `sqlite_master`'s for a journal migrated through 0028 — the `ADD COLUMN`s of 0017 … 0028
-- sit where SQLite appended them — with exactly two edits, both marked: `author_label` became `author_source_id`, and
-- the table gained its last two constraints.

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
  CHECK (author IS NULL OR author = 'AI'), author_source_id TEXT
  -- **CHANGED IN 0029.** Was `author_label TEXT`, the AI's name typed on each card. Now the id of a row of
  -- `ai_sources`, which holds the name once. Still optional: `AI` with no source named stays a legal card.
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

  -- **NEW IN 0027.** A card that names a symbol names one DEFINED ON ITS OWN ACCOUNT. Both columns, so the same
  -- symbol on two brokers is two definitions and a card can only ever be priced by its own. A card with no symbol
  -- holds NULL and is not checked (a composite key with a NULL in it references nothing).
  CONSTRAINT symbol_is_defined_on_its_account
  FOREIGN KEY (account_id, symbol) REFERENCES instruments(account_id, symbol),

  -- **NEW IN 0029.** A card's setup is a row of `setups`, and the AI it names a row of `ai_sources`. No action on
  -- delete, which in SQLite refuses the delete: a setup or a source a card names — a deleted card too — cannot be
  -- removed from under it. That is the owner's rule ("in use cannot be deleted"), held by the table.
  CONSTRAINT setup_is_one_of_the_setups
  FOREIGN KEY (setup_id) REFERENCES setups(id),
  CONSTRAINT author_source_is_one_of_the_sources
  FOREIGN KEY (author_source_id) REFERENCES ai_sources(id)
);

-- Every column named on both sides — never a positional `SELECT *`. All 55 of them; 54 copied as they are, and
-- `author_label` looked up in the list by name, without regard to case. A NULL label stays NULL.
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
   mt5_position_ticket, exit_price_scaled, exit_price_scale, exit_reason, author,
   (SELECT s.id FROM ai_sources s WHERE s.name = cards.author_label COLLATE NOCASE), copied_from_account,
   copied_from_day, mfe_price_scaled, mae_price_scaled, avg_exit_price_scaled, excursion_timeframe,
   closed_volume_lots_hundredths
  FROM cards;

DROP TABLE cards;
ALTER TABLE cards_new RENAME TO cards;

-- Recreated, because `DROP TABLE` takes the table's indexes with it — silently. Each exactly as 0027 left it.
CREATE INDEX idx_cards_account_day ON cards(account_id, day, sort_index);
CREATE INDEX idx_cards_from_plan ON cards(from_plan_card_id);
CREATE UNIQUE INDEX idx_cards_ticket ON cards(account_id, kind, mt5_ticket)
  WHERE mt5_ticket IS NOT NULL
    AND deleted_at IS NULL;
CREATE INDEX idx_cards_settles ON cards(settles_card_id);
CREATE INDEX idx_cards_definition ON cards(account_id, symbol) WHERE symbol IS NOT NULL;

-- New: the child side of the two new references, so that "is this setup, or this source, in use?" — asked before
-- every edit of a version and by every delete — does not scan `cards`.
CREATE INDEX idx_cards_setup ON cards(setup_id) WHERE setup_id IS NOT NULL;
CREATE INDEX idx_cards_author_source ON cards(author_source_id) WHERE author_source_id IS NOT NULL;

-- ## 5. What is NOT here: a trigger
--
-- "A version a card names is never edited" and "an id is for good" were first written as triggers on `setups` and
-- `setup_checklist_items` that looked into `cards`. They were taken out before this file ran anywhere: a trigger that
-- names `cards` makes every LATER rebuild of `cards` fail at `ALTER TABLE … RENAME` (`no such table: main.cards`) unless
-- that migration drops and recreates it — `migrate-rebuild.integration.test.ts` went red on exactly that — and this
-- table has been rebuilt three times already. A guard that every future migration must remember to step around costs
-- more than it holds (CLAUDE.md, priority 1).
--
-- So the two foreign keys above are what the table holds: a setup or a source in use cannot be removed. The
-- versioning rule is `shared/setups/edit.ts`, applied inside one transaction by `server/repository/setups.ts`, the
-- only code that writes these tables; no statement anywhere updates an id.
