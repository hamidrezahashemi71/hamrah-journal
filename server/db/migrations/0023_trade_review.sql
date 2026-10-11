-- 0023 — how a #trade was taken, and the position behind it (session 6; owner's rulings of 2026-10-11).
--
-- Five columns on `cards`. No table is rebuilt, no row is deleted, and no value a journal already holds is changed:
-- every card that exists keeps NULL in all five. Applied to his journal only by `pnpm db:migrate` (D-294), which takes
-- the pre-migration image first (D-261b).
--
-- ## 1. His decisions about a trade — four columns, every one advisory
--
--   setup_id            the setup with its version, an id of `shared/setups` — 'SP2L@1.0', or 'NONE' for "no setup
--                       (discretionary)". NULL is "not tagged yet", which is a different thing from 'NONE'.
--   checklist_answers   that setup's entry checklist as a JSON object, item id → 'YES' | 'NO'. An item with no key is
--                       not answered. NULL when nothing is answered — never '{}'.
--   plan_adherence      "did I follow my plan?" — 'YES', 'PARTLY', 'NO'. NULL is not answered.
--   mistake_tags        a JSON array of ids of `shared/mistakes`, each once. NULL when there are none — never '[]'.
--
-- **Blank is never "no".** A card the recorder writes holds NULL in all four, and nothing but his own save writes one:
-- none is in the day sync's blank fill or its stop fill (`server/repository/owner-columns.integration.test.ts`).
--
-- **`setup_id` and the ids inside the two JSON columns carry no list here**, on purpose: adding a setup, a version or a
-- mistake tag must never need a migration (owner's brief). Which ids exist is the registry's to say and the row schema
-- (`shared/schemas/trade-review.ts`) enforces it on every write and every read; the CHECKs hold the shape. `plan_adherence`
-- is a fixed answer, so its three values are listed.

ALTER TABLE cards ADD COLUMN setup_id TEXT
  CONSTRAINT setup_only_on_a_trade
  CHECK ( setup_id IS NULL OR kind = 'TRADE' )
  CONSTRAINT setup_id_is_an_id
  CHECK ( setup_id IS NULL OR (typeof(setup_id) = 'text' AND length(setup_id) BETWEEN 1 AND 40) );

ALTER TABLE cards ADD COLUMN checklist_answers TEXT
  CONSTRAINT checklist_only_on_a_trade
  CHECK ( checklist_answers IS NULL OR kind = 'TRADE' )
  CONSTRAINT checklist_is_a_json_object
  CHECK ( checklist_answers IS NULL OR (json_valid(checklist_answers) AND json_type(checklist_answers) = 'object' AND checklist_answers <> '{}') )
  CONSTRAINT checklist_has_its_setup
  CHECK ( checklist_answers IS NULL OR setup_id IS NOT NULL );

ALTER TABLE cards ADD COLUMN plan_adherence TEXT
  CONSTRAINT adherence_only_on_a_trade
  CHECK ( plan_adherence IS NULL OR kind = 'TRADE' )
  CONSTRAINT adherence_is_known
  CHECK ( plan_adherence IS NULL OR plan_adherence IN ('YES', 'PARTLY', 'NO') );

ALTER TABLE cards ADD COLUMN mistake_tags TEXT
  CONSTRAINT mistakes_only_on_a_trade
  CHECK ( mistake_tags IS NULL OR kind = 'TRADE' )
  CONSTRAINT mistakes_is_a_json_array
  CHECK ( mistake_tags IS NULL OR (json_valid(mistake_tags) AND json_type(mistake_tags) = 'array' AND json_array_length(mistake_tags) > 0) );

-- ## 2. `mt5_position_ticket` — the position a #trade's opening deal opened
--
-- A live-guard alert names a position (`alert_events.subject` = 'POSITION:<n>') and a #trade holds its opening deal
-- ('DEAL:<n>'); until now nothing joined the two. This is the broker's own number for the position, written by the day
-- sync from the deal — at the insert, or once into a blank — and never by a form. `alert_events` still references no
-- card (0018, D-390): the card names its position, and a proposal read from the two is derived and stored nowhere.

ALTER TABLE cards ADD COLUMN mt5_position_ticket TEXT
  CONSTRAINT position_ticket_only_on_a_trade
  CHECK ( mt5_position_ticket IS NULL OR kind = 'TRADE' )
  CONSTRAINT position_ticket_is_a_position
  CHECK ( mt5_position_ticket IS NULL OR (mt5_position_ticket GLOB 'POSITION:[1-9]*' AND substr(mt5_position_ticket, 10) NOT GLOB '*[^0-9]*' AND length(mt5_position_ticket) <= 29) );
