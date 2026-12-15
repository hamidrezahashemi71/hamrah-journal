-- 0093 — SCAN-1: «تصویر بازار», the `scan` module's switch per account, with his consent (AMENDMENT A, ruled 2026-12-02 12:39: a
-- module, OFF by default, turned on for an account; the modules spec §3 rules 3, 4 and 7; D-1192).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY HERE. The snapshot is written while the journal's page is closed, so the browser cannot keep its switch; it is the
-- account's (C1); and the schema is core even for a module (§3 rule 4), so its one table lives in the one migration line, in
-- every backup, empty while the module is off.
--
-- WHAT CHANGES, AND ONLY THIS: one new table, `scan_accounts`. No existing table, column or row is read, moved or rewritten;
-- nothing references the new table; no trigger; no index but the primary key's own. Applied to his journal only by
-- `pnpm db:migrate` (his release runs it), which takes a full image of the database first (D-261b, D-294).
--
--   account_id        the account — and the row's identity: one switch per account
--   writes            1: the snapshot is written for this account; 0: off (the row is kept — off never deletes, rule 3)
--   consent_version   the version of the switch's line he saw when he last turned it on (rule 7); 1 to 1,000,000, so the
--                     code's safe integers hold every value the table can (data-integrity-reviewer's MINOR 1)
--   consented_at      that press, UTC — a `toISOString()` (24 characters) or the same without its milliseconds (20), never
--                     another fraction, so SQLite and `Date.parse` read it alike (0088's form, D-1119)
--   consented_folder  the folder that line named — part of what he consented to; another folder writes nothing until he
--                     presses again. A path of 3 to 1024 characters (code points, as `length` counts) with no C0 control
--                     (0x00–0x1F) — the characters Windows refuses in any name: 0x01–0x1F by a GLOB class, NUL found with
--                     `instr` (a NUL inside a GLOB pattern ends the pattern, so a class reaching down to char(0) would
--                     refuse nothing). DEL and the C1 codes are kept: Windows allows them in a name
--
-- `writes` and `consent_version` have INTEGER affinity: '1', '1.0' and ' 1' are stored as the integer 1 and pass (0084's
-- note); 'on', 0.5 or a blob never does.
--
-- No moment of an OFF press is kept and no order between moments is checked: an OFF press writes `writes` alone, so a clock
-- stepped back can never refuse it (0088's lesson, D-1119). The LATEST consent only — not a history of presses.
--
-- No row until he first turns it on: a raw journal's table is empty (C17). Written only by `setScanSwitch`
-- (`server/repository/scan-accounts.ts`) — an ON press an UPSERT, an OFF press an UPDATE of `writes` alone (nothing when there
-- is no row) — and by a restore's put-back of a backup's own rows; no form's save names it. It goes with its account
-- (CASCADE); it is none of the counts the account's delete confirmation names — "a setting of the account itself", as the
-- guard's row (`account-child-counts.ts`). In a backup; a backup from before it reads as none; a restore brings the consent
-- back as it stood — the writer writes again only to the folder it names.

CREATE TABLE scan_accounts (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE
  CONSTRAINT scan_account_is_an_id
  CHECK ( typeof(account_id) = 'text' AND length(account_id) = 36 ),

  writes INTEGER NOT NULL
  CONSTRAINT scan_writes_is_a_switch
  CHECK ( typeof(writes) = 'integer' AND writes IN (0, 1) ),

  consent_version INTEGER NOT NULL
  CONSTRAINT scan_consent_version_is_a_version
  CHECK ( typeof(consent_version) = 'integer' AND consent_version BETWEEN 1 AND 1000000 ),

  consented_at TEXT NOT NULL
  CONSTRAINT scan_consented_at_is_utc
  CHECK ( ( consented_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]Z' OR consented_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]Z' )
          AND unixepoch(consented_at, 'subsec') IS NOT NULL ),

  consented_folder TEXT NOT NULL
  CONSTRAINT scan_consented_folder_is_a_path
  CHECK ( typeof(consented_folder) = 'text' AND length(consented_folder) BETWEEN 3 AND 1024
          AND consented_folder NOT GLOB '*[' || char(1) || '-' || char(31) || ']*'
          AND instr(consented_folder, char(0)) = 0 )
);
