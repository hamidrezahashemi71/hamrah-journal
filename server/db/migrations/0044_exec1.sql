-- 0044 — the plan executor's ledger, the account's switch for it, and yesterday's open plans decided (EXEC-1 and
-- PLAN-SWEEP; owner's ruling of 2026-10-22 12:10, his answers of 12:24 and the additions of 2026-10-23, D-695…).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. 10-16…10-22: the written plan was right before the market, and the losses came from what was decided at the
-- click instead (entry drift, four trades against two, size above the cap). EXEC moves his approval from the click in
-- MetaTrader to one press on a saved #plan: the journal writes a request file, and a separate EA (EXEC-2) places one
-- PENDING order. The journal keeps a ledger of what it asked for and what the EA answered — the only new storage the
-- spec allows (HAMRAH_PLAN_EXECUTOR_SPEC §3). PLAN-SWEEP: a plan left open from an earlier broker day had to be
-- withdrawn by hand on 10-22; with EXEC it is also a plan that could be sent by mistake, so the day's first open asks.
--
-- WHAT CHANGES, AND NOTHING ELSE. Two columns added to `account_guard_settings` and two new tables. No table is
-- rebuilt, no row is deleted, and no value a journal already holds is changed. Applied to his journal only by
-- `pnpm db:migrate` (D-294), which takes the pre-migration image first (D-261b).
--
-- ## `account_guard_settings` — two of his account settings
--
--   executor_enabled  «اجرای پلن از ژورنال» (E-7): 1 lets a #plan be sent to MetaTrader, 0 never. Default OFF — he
--                     turns it on per account, after FeneFX confirms an order-placing EA is allowed.
--   stale_plans       what the day's first open does with a plan still open from an earlier broker day: ASK (the dialog,
--                     the default), AUTO_WITHDRAW, AUTO_MISSED.
--
-- Every write names the columns (`server/repository/guard-settings.ts`), so each DEFAULT is read by this migration's
-- existing rows and nothing after — the same values `DEFAULT_GUARD_SETTINGS` gives an account with no row.

ALTER TABLE account_guard_settings ADD COLUMN executor_enabled INTEGER NOT NULL DEFAULT 0
  CONSTRAINT executor_enabled_is_a_switch
  CHECK ( typeof(executor_enabled) = 'integer' AND executor_enabled IN (0, 1) );

ALTER TABLE account_guard_settings ADD COLUMN stale_plans TEXT NOT NULL DEFAULT 'ASK'
  CONSTRAINT stale_plans_is_known
  CHECK ( stale_plans IN ('ASK', 'AUTO_WITHDRAW', 'AUTO_MISSED') );

-- ## `executor_orders` — the executor ledger (spec §3, EXEC-1 item 6)
--
-- One row per PLACE request the journal wrote: what was asked, and the EA's latest answer. The answers themselves are
-- the EA's ack files, applied in their `n` order (`last_ack_n`); the row holds only what the journal needs to act on
-- and to show. Nothing here is a broker figure the guard reads (D-388 stands).
--
--   id              the request's id — 8 base-36 characters, never reused: the EA refuses a second file with it
--   plan_card_id    the #plan it was sent for. A card is only marked deleted (rule 5), so its row stays and the pass
--                   can still cancel the order; when he destroys the card for good the row stays too, naming no plan
--                   (SET NULL, as `from_plan_card_id`) — the order may still be in MetaTrader, and «از پلن» of its fill
--                   must not turn MANUAL (data-integrity-reviewer, M6). It goes when the account goes (CASCADE)
--   login           the MetaTrader login the request named — the file's name and the EA's own check
--   status          SENT (written, no answer yet) · UNSENT (the journal's own end: the row was kept but its file could
--                   not be written — no order can exist) · WOULD_PLACE (DRY_RUN) · PLACED · REFUSED · REMOVED · EXPIRED · FILLED
--   refusal         the EA's refusal code, present exactly when the status is REFUSED (spec §4.2's list)
--   retcode         the trade server's return code, when the EA reported one
--   risk_minor      the order's risk at send — its loss to the stop at the sent lots, with the exit cost — in the
--                   account's minor units. E-6's R9 gate reads it: the budget's room against what this order would add
--   expires_broker  the expiry the request named, on the broker's wall clock (`YYYY-MM-DDTHH:MM:SS`)
--   order_ticket    `ORDER:<n>` from the PLACED answer — the exact link to the plan (D-359), never a guess
--   position_ticket `POSITION:<n>` from the FILLED answer — what «از پلن» is matched by (D-704)
--   cancel_id       the CANCEL / CANCEL_ALL request written for it, once (the once-per-order rule, E-6)
--   cancel_reason   why: OWNER · PLAN_CLOSED · GATE_R1 · GATE_R6 · GATE_R29 · GATE_R9 · DAY_END. With `cancel_id`
--   cancel_refusal  the EA's refusal of that cancel, when it refused it
--   last_ack_n      the last answer applied; 0 is none
--
-- It goes with its account (ON DELETE CASCADE) — and the account's delete is refused while one of its orders is live,
-- since deleting the account would remove nothing in MetaTrader and the journal could then never cancel it (M5).

CREATE TABLE executor_orders (
  id TEXT PRIMARY KEY
  CONSTRAINT executor_id_is_base36
  CHECK ( typeof(id) = 'text' AND length(id) = 8 AND id NOT GLOB '*[^0-9a-z]*' ),

  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,

  plan_card_id TEXT REFERENCES cards(id) ON DELETE SET NULL,

  login INTEGER NOT NULL
  CONSTRAINT executor_login_is_a_login
  CHECK ( typeof(login) = 'integer' AND login > 0 ),

  status TEXT NOT NULL
  CONSTRAINT executor_status_is_known
  CHECK ( status IN ('SENT', 'UNSENT', 'WOULD_PLACE', 'PLACED', 'REFUSED', 'REMOVED', 'EXPIRED', 'FILLED') ),

  refusal TEXT
  CONSTRAINT executor_refusal_is_known
  CHECK ( refusal IS NULL OR refusal IN ('BAD_FILE', 'BAD_TOKEN', 'WRONG_LOGIN', 'STALE', 'DUPLICATE_ID', 'UNKNOWN_SYMBOL',
                                         'NO_SL', 'NO_TP', 'SL_WRONG_SIDE', 'TP_WRONG_SIDE', 'TOO_CLOSE', 'LOTS_INVALID',
                                         'LOTS_ABOVE_MAX', 'RISK_ABOVE_MAX', 'MAX_PENDINGS', 'EXPIRY_INVALID', 'DISABLED',
                                         'SEND_FAILED') )
  CONSTRAINT executor_refusal_goes_with_refused
  CHECK ( (refusal IS NOT NULL) = (status = 'REFUSED') ),

  retcode INTEGER
  CONSTRAINT executor_retcode_is_an_integer
  CHECK ( retcode IS NULL OR typeof(retcode) = 'integer' ),

  risk_minor INTEGER NOT NULL
  CONSTRAINT executor_risk_is_minor_units
  CHECK ( typeof(risk_minor) = 'integer' AND risk_minor >= 0 ),

  expires_broker TEXT NOT NULL
  CONSTRAINT executor_expiry_is_broker_wall_time
  CHECK ( expires_broker GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]' ),

  order_ticket TEXT
  CONSTRAINT executor_order_is_an_order
  CHECK ( order_ticket IS NULL OR (order_ticket GLOB 'ORDER:[1-9]*' AND substr(order_ticket, 7) NOT GLOB '*[^0-9]*') ),

  position_ticket TEXT
  CONSTRAINT executor_position_is_a_position
  CHECK ( position_ticket IS NULL OR (position_ticket GLOB 'POSITION:[1-9]*' AND substr(position_ticket, 10) NOT GLOB '*[^0-9]*') ),

  cancel_id TEXT
  CONSTRAINT executor_cancel_id_is_base36
  CHECK ( cancel_id IS NULL OR (length(cancel_id) = 8 AND cancel_id NOT GLOB '*[^0-9a-z]*') ),

  cancel_reason TEXT
  CONSTRAINT executor_cancel_reason_is_known
  CHECK ( cancel_reason IS NULL OR cancel_reason IN ('OWNER', 'PLAN_CLOSED', 'GATE_R1', 'GATE_R6', 'GATE_R29', 'GATE_R9', 'DAY_END') )
  CONSTRAINT executor_cancel_is_both_or_neither
  CHECK ( (cancel_id IS NULL) = (cancel_reason IS NULL) ),

  cancel_refusal TEXT
  CONSTRAINT executor_cancel_refusal_is_known
  CHECK ( cancel_refusal IS NULL OR cancel_refusal IN ('BAD_FILE', 'BAD_TOKEN', 'WRONG_LOGIN', 'STALE', 'DUPLICATE_ID',
                                                       'DISABLED', 'SEND_FAILED') )
  CONSTRAINT executor_cancel_refusal_needs_a_cancel
  CHECK ( cancel_refusal IS NULL OR cancel_id IS NOT NULL ),

  last_ack_n INTEGER NOT NULL DEFAULT 0
  CONSTRAINT executor_ack_n_is_a_count
  CHECK ( typeof(last_ack_n) = 'integer' AND last_ack_n >= 0 ),

  created_at TEXT NOT NULL
  CONSTRAINT executor_created_is_utc
  CHECK ( unixepoch(created_at) IS NOT NULL AND created_at GLOB '*Z' ),

  updated_at TEXT NOT NULL
  CONSTRAINT executor_updated_is_utc
  CHECK ( unixepoch(updated_at) IS NOT NULL AND updated_at GLOB '*Z' )
);

CREATE INDEX idx_executor_orders_plan ON executor_orders (plan_card_id);
CREATE INDEX idx_executor_orders_account ON executor_orders (account_id, status);

-- ## `plan_sweeps` — what the day's first open decided about a plan left open from an earlier broker day (PLAN-SWEEP)
--
-- A record of the decision, and nothing more: the withdrawal is still a `plan_closures` row and «از دست رفت» still
-- `cards.missed_at`, each by its own writer. This row says it was the sweep that decided — for the review's counts, for
-- the card's «خودکار …» line, and so that a missed plan the sweep marked does not open the next day's «حس جبران؟»
-- (D-705). KEPT is «نگه دار»: listed again on a later day, never sendable (S1, D-706).
--
--   broker_day  the broker day the decision was made on — today's, not the plan's
--   choice      WITHDRAWN · MISSED · KEPT
--   actor       owner (the dialog) · system (AUTO_WITHDRAW, AUTO_MISSED)
--   at          when, in UTC (`…Z`)

CREATE TABLE plan_sweeps (
  card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,

  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,

  broker_day TEXT NOT NULL
  CONSTRAINT plan_sweep_day_is_a_day
  CHECK ( broker_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' ),

  choice TEXT NOT NULL
  CONSTRAINT plan_sweep_choice_is_known
  CHECK ( choice IN ('WITHDRAWN', 'MISSED', 'KEPT') ),

  actor TEXT NOT NULL
  CONSTRAINT plan_sweep_actor_is_known
  CHECK ( actor IN ('owner', 'system') ),

  at TEXT NOT NULL
  CONSTRAINT plan_sweep_at_is_utc
  CHECK ( unixepoch(at) IS NOT NULL AND at GLOB '*Z' ),

  PRIMARY KEY (card_id, broker_day)
);

CREATE INDEX idx_plan_sweeps_account ON plan_sweeps (account_id, broker_day);
