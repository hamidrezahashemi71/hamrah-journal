-- 0032 — price alerts, the news he set aside, and the Telegram sends (5L-D; owner's brief and rulings of 2026-10-14,
-- D-549…D-556).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. Three features of one session, in one migration by his ruling (one commit, one verify):
--   - «هشدار قیمت»: a price he wants to hear about, on the day view or from a #plan/#analysis card (R24);
--   - «نادیده»: a high-impact release he does not want warned about today (R22/R23);
--   - Telegram, a third transport beside the Windows toast and the phone push: what became of each alert sent there.
--
-- WHAT CHANGES, AND NOTHING ELSE. Three new tables. No table is rebuilt, no row is deleted, and no value a journal
-- already holds is changed. Applied to his journal only by `pnpm db:migrate` (D-294), which takes the pre-migration
-- image first (D-261b).
--
-- ## 1. `price_alerts` — one per alert he set
--
--   symbol        one of the account's own instruments when it was set (the route checks; no FK, so a definition
--                 rebuilt or restored never has to walk around an alert)
--   price_scaled  the level, at `price_scale` — the instrument's scale when it was set, kept with the level so the two
--   price_scale   can never be read apart. A quote at another scale is not judged against it (INSTR-1)
--   direction     up      — touched from below: fires when the Ask reaches the level (Ask >= level)
--                 down    — touched from above: fires when the Bid reaches it (Bid <= level)
--                 either  — whichever side the price is on when it is armed; `approach` stores which
--   approach      from_below | from_above, once known; NULL only for an `either` not yet seen against a quote
--   note          at most 60 characters, one line, may be empty
--   card_id       the #plan or #analysis it was set from, or NULL. A card he deletes is only marked deleted (D-218),
--                 so the link stays; a card removed with its account takes the alert with it anyway
--   multi_day     0 — it expires when the broker day it was armed on ends; 1 — «چندروزه», it waits
--   state         armed | fired («فعال شد») | expired. It fires once; he re-arms it or deletes it
--   armed_count   1 when set, +1 at each re-arm — R24's step, so the alert log's unique key lets a re-armed alert fire
--                 once more and never twice
--   armed_broker_day  the broker day it was (re-)armed on — what "expires at the broker day end" is measured from
--   fired_at, fired_quote_scaled  when it fired and the price that reached the level; both NULL unless fired
--
-- It goes with its account (ON DELETE CASCADE), and the account's delete confirmation counts it: he wrote it (rule 6).

CREATE TABLE price_alerts (
  id TEXT PRIMARY KEY
  CONSTRAINT price_alert_id_is_an_id
  CHECK ( typeof(id) = 'text' AND length(id) = 36 ),

  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,

  symbol TEXT NOT NULL
  CONSTRAINT price_alert_symbol_is_a_symbol
  CHECK ( typeof(symbol) = 'text' AND length(symbol) BETWEEN 3 AND 12 AND symbol NOT GLOB '*[^A-Z0-9]*' ),

  price_scaled INTEGER NOT NULL
  CONSTRAINT price_alert_price_is_a_positive_integer
  CHECK ( typeof(price_scaled) = 'integer' AND price_scaled > 0 ),

  price_scale INTEGER NOT NULL
  CONSTRAINT price_alert_scale_is_a_power_of_ten
  CHECK ( price_scale IN (1, 10, 100, 1000, 10000, 100000, 1000000, 10000000, 100000000) ),

  direction TEXT NOT NULL
  CONSTRAINT price_alert_direction_is_known
  CHECK ( direction IN ('up', 'down', 'either') ),

  approach TEXT
  CONSTRAINT price_alert_approach_is_known
  CHECK ( approach IS NULL OR approach IN ('from_below', 'from_above') )
  CONSTRAINT price_alert_approach_follows_direction
  CHECK ( (direction = 'up' AND approach IS 'from_below')
       OR (direction = 'down' AND approach IS 'from_above')
       OR direction = 'either' ),

  note TEXT NOT NULL
  CONSTRAINT price_alert_note_is_one_short_line
  CHECK ( typeof(note) = 'text' AND length(note) <= 60 AND note NOT GLOB ' *' AND note NOT GLOB '* '
          AND instr(note, char(0)) = 0 AND instr(note, char(10)) = 0 AND instr(note, char(13)) = 0 ),

  card_id TEXT REFERENCES cards(id) ON DELETE SET NULL,

  multi_day INTEGER NOT NULL
  CONSTRAINT price_alert_multi_day_is_a_flag
  CHECK ( multi_day IN (0, 1) ),

  state TEXT NOT NULL
  CONSTRAINT price_alert_state_is_known
  CHECK ( state IN ('armed', 'fired', 'expired') ),

  armed_count INTEGER NOT NULL
  CONSTRAINT price_alert_armed_count_is_positive
  CHECK ( typeof(armed_count) = 'integer' AND armed_count >= 1 ),

  armed_broker_day TEXT NOT NULL
  CONSTRAINT price_alert_armed_day_is_a_day
  CHECK ( armed_broker_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' ),

  fired_at TEXT
  CONSTRAINT price_alert_fired_at_is_an_instant
  CHECK ( fired_at IS NULL OR (unixepoch(fired_at) IS NOT NULL AND (fired_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR fired_at GLOB '*Z')) ),

  fired_quote_scaled INTEGER
  CONSTRAINT price_alert_fired_quote_is_a_positive_integer
  CHECK ( fired_quote_scaled IS NULL OR (typeof(fired_quote_scaled) = 'integer' AND fired_quote_scaled > 0) ),

  created_at TEXT NOT NULL
  CONSTRAINT price_alert_created_at_is_an_instant
  CHECK ( unixepoch(created_at) IS NOT NULL AND (created_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR created_at GLOB '*Z') ),

  CONSTRAINT price_alert_fired_has_its_facts
  CHECK ( (state = 'fired') = (fired_at IS NOT NULL AND fired_quote_scaled IS NOT NULL)
          AND (fired_at IS NULL) = (fired_quote_scaled IS NULL)
          AND (state <> 'fired' OR approach IS NOT NULL) )
);

CREATE INDEX idx_price_alerts_account ON price_alerts(account_id, state);

-- ## 2. `news_ignores` — a high-impact release he marked «نادیده»
--
--   value_id    MetaTrader's id of that one release (`MqlCalendarValue.id`): the occurrence, so «نادیده» holds for that
--               day's release and never for the same event next month
--   broker_day  the broker day of the release, for reading; the key is the occurrence
--
-- Neither R22 nor R23 fires for it while the row is there; removing the row («دوباره هشدار بده») lets them fire again.

CREATE TABLE news_ignores (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,

  value_id TEXT NOT NULL
  CONSTRAINT news_ignore_value_id_is_an_id
  CHECK ( typeof(value_id) = 'text' AND length(value_id) BETWEEN 1 AND 20 AND value_id NOT GLOB '*[^0-9]*' ),

  broker_day TEXT NOT NULL
  CONSTRAINT news_ignore_broker_day_is_a_day
  CHECK ( broker_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' ),

  created_at TEXT NOT NULL
  CONSTRAINT news_ignore_created_at_is_an_instant
  CHECK ( unixepoch(created_at) IS NOT NULL AND (created_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR created_at GLOB '*Z') ),

  PRIMARY KEY (account_id, value_id)
);

-- ## 3. `telegram_sends` — what became of an alert sent to Telegram
--
-- One row per alert of a level he chose for Telegram (default 2 and 3), opened when the alert is stored. The bot token
-- is NEVER here, nor anywhere in the database: it lives in `data/secrets/` alone (D-553).
--
--   state     pending — not sent yet, or its one retry is due at `next_at`
--             sent    — Telegram accepted it
--             failed  — two tries failed; `error` says why, with no secret in it
--   attempts  the tries made: 0, 1 or 2, counted BEFORE each try goes out. A failed first try is retried once, ten
--             seconds later, and never again; a second try that never answered (the journal stopped) is failed when
--             its time is up
--   next_at   when the row is next looked at: the first try at once, the retry ten seconds after the first
--
-- The row goes with its alert, and the alert with its account (ON DELETE CASCADE, twice).

CREATE TABLE telegram_sends (
  -- NOT NULL by hand: a TEXT primary key of a rowid table takes NULL, and a NULL is no alert's (`data-integrity-reviewer`).
  alert_id TEXT NOT NULL PRIMARY KEY REFERENCES alert_events(id) ON DELETE CASCADE,

  state TEXT NOT NULL
  CONSTRAINT telegram_state_is_known
  CHECK ( state IN ('pending', 'sent', 'failed') ),

  attempts INTEGER NOT NULL
  CONSTRAINT telegram_attempts_are_at_most_two
  CHECK ( typeof(attempts) = 'integer' AND attempts BETWEEN 0 AND 2 ),

  next_at TEXT
  CONSTRAINT telegram_next_at_is_an_instant
  CHECK ( next_at IS NULL OR (unixepoch(next_at) IS NOT NULL AND (next_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR next_at GLOB '*Z')) ),

  error TEXT
  CONSTRAINT telegram_error_is_short
  CHECK ( error IS NULL OR (typeof(error) = 'text' AND length(error) BETWEEN 1 AND 200) ),

  updated_at TEXT NOT NULL
  CONSTRAINT telegram_updated_at_is_an_instant
  CHECK ( unixepoch(updated_at) IS NOT NULL AND (updated_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR updated_at GLOB '*Z') ),

  CONSTRAINT telegram_state_has_its_facts
  CHECK ( (state = 'pending' AND next_at IS NOT NULL AND error IS NULL)
       OR (state = 'sent'    AND attempts >= 1 AND next_at IS NULL AND error IS NULL)
       OR (state = 'failed'  AND attempts = 2  AND next_at IS NULL AND error IS NOT NULL) )
);
