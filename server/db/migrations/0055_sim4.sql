-- 0055 — the simulator's mechanical player: its twin account, and every SP2L hit it decided (SIM-4; the owner's brief of
-- 2026-11-01 and his plan-mode rulings R1–R6, D-881 …).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. STATS-1 is to answer «مکانیکی در برابر من»: the same replayed days, the same detector, his discretion against none.
-- So, in the simulator only, a player takes every SP2L hit the 09:30 proposal allows, with no human input, sized by his
-- SIM account's own rules, on the replay's own book of its own (HAMRAH_SIM_SPEC.md §8). It trades in **a twin account of
-- his** (R1): its own balance and its own daily cap, so his balance, his caps, his R32 size and his PROP rooms never see
-- it, and no figure of his needs to learn to leave it out. Its cards are written by the day sync's own engine.
--
-- WHAT CHANGES, AND NOTHING ELSE. Two new tables. No table is rebuilt, no row is deleted, no value a journal holds is
-- changed. Applied to a journal only by `pnpm db:migrate` (D-294), which takes the pre-migration image first (D-261b).
-- His journal (WORK) will never hold a row of either: the twin is a SIM account (0045), which his journal refuses to start
-- on or to restore (SIM-D7), and the toggle exists only in the simulator.
--
-- Both are machine-written, as `signals` is (D-863): each goes with its account (ON DELETE CASCADE), and neither is one
-- of the counts the account's delete confirmation names. Both are in a backup (`server/backup/`).
--
-- ## 1. `sim_players` — which account is a twin, whose rules it plays by, and its switch
--
--   account_id      the twin (a SIM account bound to the player's own login on the replay)
--   of_account_id   his SIM account, whose rules it reads live — NULL once his account is deleted: the twin stays a
--                   twin (its cards read-only for good), and no pass or switch finds it again
--   is_on           the switch in the transport bar; a hit met while off is recorded OFF, never taken later
--   switched_at     when the switch last moved
--   created_at      when the twin was made — his first switch-on

CREATE TABLE sim_players (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,

  of_account_id TEXT UNIQUE REFERENCES accounts(id) ON DELETE SET NULL
  CONSTRAINT sim_player_is_not_its_own_account
  CHECK ( of_account_id IS NULL OR of_account_id <> account_id ),

  is_on INTEGER NOT NULL
  CONSTRAINT sim_player_switch_is_a_boolean
  CHECK ( is_on IN (0, 1) ),

  switched_at TEXT NOT NULL
  CONSTRAINT sim_player_switched_at_is_an_instant
  CHECK ( unixepoch(switched_at) IS NOT NULL AND (switched_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR switched_at GLOB '*Z') ),

  created_at TEXT NOT NULL
  CONSTRAINT sim_player_created_at_is_an_instant
  CHECK ( unixepoch(created_at) IS NOT NULL AND (created_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR created_at GLOB '*Z') )
  -- No rule ties `is_on` to `of_account_id`: his account's delete sets it NULL with the switch as it was (a CHECK there
  -- would refuse the delete itself — found by the restore test). A twin of nobody is found by no pass and no switch.
);

-- ## 2. `mechanical_plays` — one row per hit the player decided, written once with its #plan, never changed
--
--   account_id           the twin
--   symbol, side         the hit's
--   signal_time          the signal bar's opening minute, BROKER clock — the hit's identity, as in `signals` (0052)
--   key_time             the key bar's opening minute: the hit is known from its close, when a taken order is set up
--   broker_day           the calendar day of signal_time
--   context              the 09:30 proposal it was decided under (R2): UP · DOWN · RANGE · UNKNOWN
--   price_scale          the scale every price here is at
--   e1/sl/tp/atr_scaled  the detector's figures — the plan's source record (P2)
--   decision             TAKE · SKIP
--   reason               why a skip: OFF · NO_RISK_PCT · HOLDING · DAY_CAP · MAX_TRADES · RR_BELOW_MIN · NO_STOP_DISTANCE
--                        · BELOW_MIN_LOT — NULL on a take
--   lots_hundredths      a take's volume, floored to the lot step
--   risk_minor           what that volume risks to the stop, in the account's minor units
--   order_ticket         the take's order on the player's book (SIM-P5), the ticket its #plan holds
--   plan_card_id         the take's #plan
--   decided_at           when the journal decided it

CREATE TABLE mechanical_plays (
  id TEXT PRIMARY KEY
  CONSTRAINT mechanical_play_id_is_an_id
  CHECK ( typeof(id) = 'text' AND length(id) = 36 ),

  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,

  symbol TEXT NOT NULL
  CONSTRAINT mechanical_play_symbol_is_a_symbol
  CHECK ( typeof(symbol) = 'text' AND length(symbol) BETWEEN 1 AND 32 ),

  signal_time INTEGER NOT NULL
  CONSTRAINT mechanical_play_signal_is_a_minute
  CHECK ( typeof(signal_time) = 'integer' AND signal_time > 0 AND signal_time % 60 = 0 ),

  key_time INTEGER NOT NULL
  CONSTRAINT mechanical_play_key_follows_the_signal
  CHECK ( typeof(key_time) = 'integer' AND key_time % 60 = 0 AND key_time > signal_time ),

  broker_day TEXT NOT NULL
  CONSTRAINT mechanical_play_day_is_its_signals_day
  CHECK ( broker_day IS date(signal_time, 'unixepoch') ),

  side TEXT NOT NULL
  CONSTRAINT mechanical_play_side_is_known
  CHECK ( side IN ('LONG', 'SHORT') ),

  context TEXT NOT NULL
  CONSTRAINT mechanical_play_context_is_known
  CHECK ( context IN ('UP', 'DOWN', 'RANGE', 'UNKNOWN') ),

  price_scale INTEGER NOT NULL
  CONSTRAINT mechanical_play_scale_is_a_power_of_ten
  CHECK ( price_scale IN (1, 10, 100, 1000, 10000, 100000, 1000000, 10000000, 100000000) ),

  e1_scaled INTEGER NOT NULL CONSTRAINT mechanical_play_e1_is_a_price CHECK ( typeof(e1_scaled) = 'integer' AND e1_scaled > 0 ),
  sl_scaled INTEGER NOT NULL CONSTRAINT mechanical_play_sl_is_a_price CHECK ( typeof(sl_scaled) = 'integer' AND sl_scaled > 0 ),
  tp_scaled INTEGER NOT NULL CONSTRAINT mechanical_play_tp_is_a_price CHECK ( typeof(tp_scaled) = 'integer' AND tp_scaled > 0 ),
  atr_scaled INTEGER NOT NULL CONSTRAINT mechanical_play_atr_is_a_price CHECK ( typeof(atr_scaled) = 'integer' AND atr_scaled > 0 ),

  decision TEXT NOT NULL
  CONSTRAINT mechanical_play_decision_is_known
  CHECK ( decision IN ('TAKE', 'SKIP') ),

  reason TEXT
  CONSTRAINT mechanical_play_reason_is_known
  CHECK ( reason IS NULL OR reason IN ('OFF', 'NO_RISK_PCT', 'HOLDING', 'DAY_CAP', 'MAX_TRADES', 'RR_BELOW_MIN', 'NO_STOP_DISTANCE', 'BELOW_MIN_LOT') ),

  lots_hundredths INTEGER
  CONSTRAINT mechanical_play_lots_are_a_volume
  CHECK ( lots_hundredths IS NULL OR (typeof(lots_hundredths) = 'integer' AND lots_hundredths > 0) ),

  risk_minor INTEGER
  CONSTRAINT mechanical_play_risk_is_money
  CHECK ( risk_minor IS NULL OR (typeof(risk_minor) = 'integer' AND risk_minor >= 0) ),

  order_ticket TEXT
  CONSTRAINT mechanical_play_order_is_a_ticket
  CHECK ( order_ticket IS NULL OR (order_ticket GLOB 'ORDER:[1-9]*' AND substr(order_ticket, 7) NOT GLOB '*[^0-9]*') ),

  plan_card_id TEXT REFERENCES cards(id) ON DELETE CASCADE,

  decided_at TEXT NOT NULL
  CONSTRAINT mechanical_play_decided_at_is_an_instant
  CHECK ( unixepoch(decided_at) IS NOT NULL AND (decided_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR decided_at GLOB '*Z') ),

  -- On a trend day, with the trend only (R2: SIG-A's `sidesFor`).
  CONSTRAINT mechanical_play_with_the_trend
  CHECK ( NOT ((context = 'UP' AND side = 'SHORT') OR (context = 'DOWN' AND side = 'LONG')) ),

  -- The detector's levels lie on their sides of E1.
  CONSTRAINT mechanical_play_levels_on_their_sides
  CHECK ( (side = 'LONG' AND sl_scaled < e1_scaled AND e1_scaled < tp_scaled)
       OR (side = 'SHORT' AND tp_scaled < e1_scaled AND e1_scaled < sl_scaled) ),

  -- A skip says why, and names nothing it did not do; a take names its size, its order and its plan.
  CONSTRAINT mechanical_play_skip_says_why
  CHECK ( (decision = 'TAKE') = (reason IS NULL) ),

  CONSTRAINT mechanical_play_take_names_its_order
  CHECK ( (decision = 'TAKE') = (lots_hundredths IS NOT NULL)
      AND (decision = 'TAKE') = (risk_minor IS NOT NULL)
      AND (decision = 'TAKE') = (order_ticket IS NOT NULL)
      AND (decision = 'TAKE') = (plan_card_id IS NOT NULL) ),

  UNIQUE (account_id, signal_time, side)
);

CREATE INDEX idx_mechanical_plays_day ON mechanical_plays(account_id, broker_day);
