-- 0022 — automatic recording (5L-B; HAMRAH_LIVE_ASSISTANT_SPEC §1.5 and §3 L-B; owner's rulings of 2026-10-11).
--
-- One setting and one new table. No table is rebuilt, no row is deleted, and no value a journal already holds is
-- changed. Applied to his journal only by `pnpm db:migrate` (D-294), which takes the pre-migration image first (D-261b).
--
-- ## 1. `account_guard_settings.auto_record` — the switch
--
-- Whether the live guard writes a #trade when a position opens and a #result at each exit deal, without a press.
-- 1 is on, 0 is off — never NULL: it is a switch, not a threshold. A row that already exists takes 1, which is what an
-- account with no row is recorded by (`DEFAULT_GUARD_SETTINGS`); `migrate-auto-record.integration.test.ts` holds the
-- two equal. Every write names the column (`server/repository/guard-settings.ts`).

ALTER TABLE account_guard_settings ADD COLUMN auto_record INTEGER NOT NULL DEFAULT 1
  CONSTRAINT auto_record_is_a_switch
  CHECK ( typeof(auto_record) = 'integer' AND auto_record IN (0, 1) );

-- ## 2. `deleted_card_tickets` — a ticket whose card he destroyed
--
-- A card he deleted keeps its row (14e), and that row is what tells a sync "he deleted this — do not write it again"
-- (D-324). Destroying the card for good (14g) removed the row, and with it the only record: the next sync would offer
-- the deal as new, and the automatic recording — which asks nobody — would write it straight back. So the destroy
-- writes one row here, in its own transaction, and both the day sync and the automatic recording read it beside the
-- deleted cards (owner's ruling, 2026-10-11).
--
--   kind         the destroyed card's kind — a ticket is held per kind, as `idx_cards_ticket` holds it (D-235). Shape
--                only: the kinds are the registry's to name, and a destroyed card's kind is copied, never typed
--   mt5_ticket   the ticket it held, namespaced as on `cards` (0008)
--   card_id      the id the card had. Not a foreign key: the card is gone, which is the point
--   deleted_at   when he deleted the card — its own `deleted_at`, not the moment it was destroyed
--
-- One row per account, kind and ticket: a ticket written again by his own tick in the day sync and destroyed again
-- replaces its row. It goes with its account.

CREATE TABLE deleted_card_tickets (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,

  kind TEXT NOT NULL
  CONSTRAINT deleted_ticket_kind_is_a_kind_id
  CHECK ( length(kind) BETWEEN 1 AND 20 AND kind NOT GLOB '*[^A-Z_]*' ),

  mt5_ticket TEXT NOT NULL
  CONSTRAINT deleted_ticket_is_namespaced
  CHECK ( ( mt5_ticket GLOB 'ORDER:[1-9]*'
         OR mt5_ticket GLOB 'POSITION:[1-9]*'
         OR mt5_ticket GLOB 'DEAL:[1-9]*' )
      AND substr(mt5_ticket, instr(mt5_ticket, ':') + 1) NOT GLOB '*[^0-9]*' ),

  card_id TEXT NOT NULL
  CONSTRAINT deleted_ticket_card_id_is_not_empty
  CHECK ( length(card_id) BETWEEN 1 AND 100 ),

  deleted_at TEXT NOT NULL
  CONSTRAINT deleted_ticket_deleted_at_is_an_instant
  CHECK ( unixepoch(deleted_at) IS NOT NULL
      AND (deleted_at GLOB '*[+-][0-9][0-9]:[0-9][0-9]' OR deleted_at GLOB '*Z') ),

  PRIMARY KEY (account_id, kind, mt5_ticket)
);
