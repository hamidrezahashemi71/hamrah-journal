-- 0098 — SCAN-2 revision B: «پلن از چت» — the `scan` module's two doors per account (the paste and the plan folder), each
-- with his consent (AMENDMENT A, ruled 2026-12-02 12:39: a module, OFF by default; the modules spec §3 rules 3, 4 and 7), the
-- record of every card born from outside text (`outside_cards`, SCAN-3's shape, its §6.2), and every file the folder door
-- has read (`plan_inbox`), so a block is offered once (owner's rulings of 2026-12-23, R2 to R4; the plan
-- `specs\plans\SCAN-2_PLAN.md` revision B, §6.1; D-1261).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHAT CHANGES, AND ONLY THIS: three new tables and one partial unique index. No existing table, column or row is read,
-- moved or rewritten; no trigger. Applied to his journal only by `pnpm db:migrate` (his release runs it), which takes a
-- full image of the database first (D-261b, D-294).
--
-- plan_door_accounts — one row per account, made by his first ON press of either door:
--   pastes / files             1 on, 0 off (the row is kept: off never deletes, rule 3)
--   paste_consent_version / paste_consented_at   the version of the paste's line he last switched it on under, and that
--                              press, UTC; NULL until then
--   file_consent_version / file_consented_at / file_consented_folder   the same for the plan folder, and the folder that line
--                              named: part of what he consented to, as `scan_accounts` holds it (0093). Another folder reads
--                              nothing until he presses again
-- An ON press writes its own door's columns; an OFF press writes its switch alone, so a clock stepped back can never refuse
-- it (0088's lesson, D-1119). It goes with its account (CASCADE), and is none of the counts an account's delete names.
--
-- outside_cards — one row per card born from outside text, written once in the create's own transaction and by a restore;
-- never updated. The card's kind is checked by the repository through the registry, never here (D-087). The card's soft
-- delete keeps it; its removal takes it (CASCADE).
--   source                     PLAN_BLOCK (pasted), PLAN_FILE (the folder), SCAN_LOG (SCAN-3's; reserved, no writer yet)
--   format_version             the block's grammar version (1 or 2), or SCAN-3's line version
--   scan_id                    the snapshot the chat named; required for SCAN_LOG
--   block_sha256               the block's identity (64 lower-case hex); required for PLAN_BLOCK and PLAN_FILE
--   read_written_broker, read_tick_broker, m1_closed_broker, m5_closed_broker   the block's four stamps of the broker's wall
--                              clock, as written: kept and shown, never judged
--   chat_clock                 the chat's clock at its last read, with its offset, as written; never used for age
--   age_seconds                the journal's broker time at its first read of the block, less `read_written_broker`; NULL
--                              when either is unknown. Bounded only by what two four-digit years can differ, for nothing is
--                              refused for age (R4)
--   seen_at                    the paste, or the file's first read, UTC
--
-- plan_inbox — one row per file of the plan folder that was read, with its outcome, so a file is read again only when it
-- changes and a block is offered once. Written by the scan listener and, for TAKEN, by the create's own transaction.
--   file_name                  the file's name, never a path
--   size_bytes / mtime_ms      as it was read; another size or time reads it again
--   state / refusal            READY · SEEN_BEFORE · REFUSED (with why) · OTHER_LOGIN · LAPSED · TAKEN · DISMISSED
--   age_seconds                the block's age at that first read, as `outside_cards` holds it: a later look can open the file
--                              again for its figures, and never for this
--   account_id                 the folder serves every account, so it is known only once the block's login resolves
--   card_id                    the card made from it; SET NULL when that card is removed, and the row stays TAKEN, so the
--                              block is never offered again. So no CHECK asks a TAKEN row for a card
--
-- A row with no account goes with no account's delete, so a restore empties `plan_inbox` itself before it puts the backup's
-- rows back (data-integrity-reviewer, 2026-12-27).
--
-- Every raw journal's three tables are empty (C17). All three are in a backup; one from before this file reads as none.

CREATE TABLE plan_door_accounts (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE
  CONSTRAINT plan_door_account_is_an_id
  CHECK ( typeof(account_id) = 'text' AND length(account_id) = 36 ),

  pastes INTEGER NOT NULL DEFAULT 0
  CONSTRAINT plan_door_pastes_is_a_switch
  CHECK ( typeof(pastes) = 'integer' AND pastes IN (0, 1) ),

  files INTEGER NOT NULL DEFAULT 0
  CONSTRAINT plan_door_files_is_a_switch
  CHECK ( typeof(files) = 'integer' AND files IN (0, 1) ),

  paste_consent_version INTEGER
  CONSTRAINT plan_door_paste_version_is_a_version
  CHECK ( paste_consent_version IS NULL OR ( typeof(paste_consent_version) = 'integer' AND paste_consent_version BETWEEN 1 AND 1000000 ) ),

  paste_consented_at TEXT
  CONSTRAINT plan_door_paste_consented_at_is_utc
  CHECK ( paste_consented_at IS NULL OR ( typeof(paste_consented_at) = 'text' AND (paste_consented_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]Z' OR paste_consented_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]Z')
          AND unixepoch(paste_consented_at, 'subsec') IS NOT NULL AND instr(paste_consented_at, char(0)) = 0 ) ),

  file_consent_version INTEGER
  CONSTRAINT plan_door_file_version_is_a_version
  CHECK ( file_consent_version IS NULL OR ( typeof(file_consent_version) = 'integer' AND file_consent_version BETWEEN 1 AND 1000000 ) ),

  file_consented_at TEXT
  CONSTRAINT plan_door_file_consented_at_is_utc
  CHECK ( file_consented_at IS NULL OR ( typeof(file_consented_at) = 'text' AND (file_consented_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]Z' OR file_consented_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]Z')
          AND unixepoch(file_consented_at, 'subsec') IS NOT NULL AND instr(file_consented_at, char(0)) = 0 ) ),

  file_consented_folder TEXT
  CONSTRAINT plan_door_file_consented_folder_is_a_path
  CHECK ( file_consented_folder IS NULL OR ( typeof(file_consented_folder) = 'text' AND length(file_consented_folder) BETWEEN 3 AND 1024
          AND file_consented_folder NOT GLOB '*[' || char(1) || '-' || char(31) || ']*'
          AND instr(file_consented_folder, char(0)) = 0 ) ),

  CONSTRAINT plan_door_paste_consent_is_whole
  CHECK ( (paste_consent_version IS NULL) = (paste_consented_at IS NULL) ),

  CONSTRAINT plan_door_file_consent_is_whole
  CHECK ( (file_consent_version IS NULL) = (file_consented_at IS NULL) AND (file_consent_version IS NULL) = (file_consented_folder IS NULL) ),

  CONSTRAINT plan_door_paste_on_has_consent
  CHECK ( pastes = 0 OR paste_consent_version IS NOT NULL ),

  CONSTRAINT plan_door_file_on_has_consent
  CHECK ( files = 0 OR file_consent_version IS NOT NULL )
);

CREATE TABLE outside_cards (
  card_id TEXT PRIMARY KEY REFERENCES cards(id) ON DELETE CASCADE
  CONSTRAINT outside_card_is_an_id
  CHECK ( typeof(card_id) = 'text' AND length(card_id) = 36 ),

  source TEXT NOT NULL
  CONSTRAINT outside_card_source_is_known
  CHECK ( source IN ('PLAN_BLOCK', 'PLAN_FILE', 'SCAN_LOG') ),

  format_version INTEGER NOT NULL
  CONSTRAINT outside_card_format_version_is_a_version
  CHECK ( typeof(format_version) = 'integer' AND format_version BETWEEN 1 AND 1000000 ),

  scan_id TEXT
  CONSTRAINT outside_card_scan_id_is_plain
  CHECK ( scan_id IS NULL OR ( typeof(scan_id) = 'text' AND length(scan_id) BETWEEN 1 AND 80
          AND scan_id NOT GLOB '*[^0-9A-Za-z._:-]*' AND instr(scan_id, char(0)) = 0 ) ),

  block_sha256 TEXT
  CONSTRAINT outside_card_block_is_a_sha256
  CHECK ( block_sha256 IS NULL OR ( typeof(block_sha256) = 'text' AND length(block_sha256) = 64 AND block_sha256 NOT GLOB '*[^0-9a-f]*' AND instr(block_sha256, char(0)) = 0 ) ),

  read_written_broker TEXT
  CONSTRAINT outside_card_read_written_broker_is_broker_time
  CHECK ( read_written_broker IS NULL OR ( typeof(read_written_broker) = 'text' AND read_written_broker GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9] [0-9][0-9]:[0-9][0-9]:[0-9][0-9]'
          AND datetime(read_written_broker) IS read_written_broker AND substr(read_written_broker, 12, 2) < '24' ) ),

  read_tick_broker TEXT
  CONSTRAINT outside_card_read_tick_broker_is_broker_time
  CHECK ( read_tick_broker IS NULL OR ( typeof(read_tick_broker) = 'text' AND read_tick_broker GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9] [0-9][0-9]:[0-9][0-9]:[0-9][0-9]'
          AND datetime(read_tick_broker) IS read_tick_broker AND substr(read_tick_broker, 12, 2) < '24' ) ),

  m1_closed_broker TEXT
  CONSTRAINT outside_card_m1_closed_broker_is_broker_time
  CHECK ( m1_closed_broker IS NULL OR ( typeof(m1_closed_broker) = 'text' AND m1_closed_broker GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9] [0-9][0-9]:[0-9][0-9]:[0-9][0-9]'
          AND datetime(m1_closed_broker) IS m1_closed_broker AND substr(m1_closed_broker, 12, 2) < '24' ) ),

  m5_closed_broker TEXT
  CONSTRAINT outside_card_m5_closed_broker_is_broker_time
  CHECK ( m5_closed_broker IS NULL OR ( typeof(m5_closed_broker) = 'text' AND m5_closed_broker GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9] [0-9][0-9]:[0-9][0-9]:[0-9][0-9]'
          AND datetime(m5_closed_broker) IS m5_closed_broker AND substr(m5_closed_broker, 12, 2) < '24' ) ),

  chat_clock TEXT
  CONSTRAINT outside_card_chat_clock_is_an_instant
  CHECK ( chat_clock IS NULL OR ( typeof(chat_clock) = 'text' AND chat_clock GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9][+-][0-9][0-9]:[0-9][0-9]'
          AND unixepoch(chat_clock) IS NOT NULL AND instr(chat_clock, char(0)) = 0
          AND datetime(substr(chat_clock, 1, 19)) IS replace(substr(chat_clock, 1, 19), 'T', ' ') AND substr(chat_clock, 12, 2) < '24' ) ),

  age_seconds INTEGER
  CONSTRAINT outside_card_age_is_seconds
  CHECK ( age_seconds IS NULL OR ( typeof(age_seconds) = 'integer' AND age_seconds BETWEEN -400000000000 AND 400000000000 ) ),

  seen_at TEXT NOT NULL
  CONSTRAINT outside_card_seen_at_is_utc
  CHECK ( typeof(seen_at) = 'text' AND (seen_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]Z' OR seen_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]Z')
          AND unixepoch(seen_at, 'subsec') IS NOT NULL AND instr(seen_at, char(0)) = 0 ),

  CONSTRAINT outside_card_block_has_identity
  CHECK ( source = 'SCAN_LOG' OR block_sha256 IS NOT NULL ),

  CONSTRAINT outside_scan_card_names_its_scan
  CHECK ( source <> 'SCAN_LOG' OR scan_id IS NOT NULL ),

  CONSTRAINT outside_card_age_has_its_read
  CHECK ( age_seconds IS NULL OR read_written_broker IS NOT NULL )
);

CREATE TABLE plan_inbox (
  file_name TEXT PRIMARY KEY NOT NULL
  CONSTRAINT plan_inbox_file_name_is_a_plan_file
  CHECK ( typeof(file_name) = 'text' AND length(file_name) BETWEEN 26 AND 61
          AND file_name GLOB 'plan-[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]-[0-9][0-9][0-9][0-9][0-9][0-9]-*.txt'
          AND substr(file_name, 22, length(file_name) - 25) NOT GLOB '*[^0-9A-Z._-]*' AND instr(file_name, char(0)) = 0 ),

  size_bytes INTEGER NOT NULL
  CONSTRAINT plan_inbox_size_is_bytes
  CHECK ( typeof(size_bytes) = 'integer' AND size_bytes BETWEEN 0 AND 9007199254740991 ),

  mtime_ms INTEGER NOT NULL
  CONSTRAINT plan_inbox_mtime_is_ms
  CHECK ( typeof(mtime_ms) = 'integer' AND mtime_ms BETWEEN -9007199254740991 AND 9007199254740991 ),

  block_sha256 TEXT
  CONSTRAINT plan_inbox_block_is_a_sha256
  CHECK ( block_sha256 IS NULL OR ( typeof(block_sha256) = 'text' AND length(block_sha256) = 64 AND block_sha256 NOT GLOB '*[^0-9a-f]*' AND instr(block_sha256, char(0)) = 0 ) ),

  state TEXT NOT NULL
  CONSTRAINT plan_inbox_state_is_known
  CHECK ( state IN ('READY', 'SEEN_BEFORE', 'REFUSED', 'OTHER_LOGIN', 'LAPSED', 'TAKEN', 'DISMISSED') ),

  refusal TEXT
  CONSTRAINT plan_inbox_refusal_is_a_line
  CHECK ( refusal IS NULL OR ( typeof(refusal) = 'text' AND length(refusal) BETWEEN 1 AND 300
          AND refusal NOT GLOB '*[' || char(1) || '-' || char(31) || ']*' AND instr(refusal, char(0)) = 0 ) ),

  age_seconds INTEGER
  CONSTRAINT plan_inbox_age_is_seconds
  CHECK ( age_seconds IS NULL OR ( typeof(age_seconds) = 'integer' AND age_seconds BETWEEN -400000000000 AND 400000000000 ) ),

  seen_at TEXT NOT NULL
  CONSTRAINT plan_inbox_seen_at_is_utc
  CHECK ( typeof(seen_at) = 'text' AND (seen_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]Z' OR seen_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]Z')
          AND unixepoch(seen_at, 'subsec') IS NOT NULL AND instr(seen_at, char(0)) = 0 ),

  card_id TEXT REFERENCES cards(id) ON DELETE SET NULL
  CONSTRAINT plan_inbox_card_is_an_id
  CHECK ( card_id IS NULL OR ( typeof(card_id) = 'text' AND length(card_id) = 36 ) ),

  account_id TEXT REFERENCES accounts(id) ON DELETE CASCADE
  CONSTRAINT plan_inbox_account_is_an_id
  CHECK ( account_id IS NULL OR ( typeof(account_id) = 'text' AND length(account_id) = 36 ) ),

  CONSTRAINT plan_inbox_resolved_has_account
  CHECK ( state IN ('REFUSED', 'OTHER_LOGIN') OR account_id IS NOT NULL ),

  CONSTRAINT plan_inbox_refused_says_why
  CHECK ( (state = 'REFUSED') = (refusal IS NOT NULL) ),

  CONSTRAINT plan_inbox_read_whole_has_identity
  CHECK ( state = 'REFUSED' OR block_sha256 IS NOT NULL ),

  CONSTRAINT plan_inbox_age_only_when_read
  CHECK ( age_seconds IS NULL OR block_sha256 IS NOT NULL ),

  CONSTRAINT plan_inbox_card_only_when_taken
  CHECK ( card_id IS NULL OR state = 'TAKEN' )
);

-- One offered row per block of an account: a second file holding the same block is SEEN_BEFORE.
CREATE UNIQUE INDEX uq_plan_inbox_block ON plan_inbox(account_id, block_sha256) WHERE state IN ('READY', 'TAKEN', 'DISMISSED', 'LAPSED');
