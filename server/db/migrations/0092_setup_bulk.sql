-- 0092 — a bulk change of plays is one batch in the card history (SETUP-BULK-1; the owner's ruling of 2026-12-02 11:16; D-1186).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. «تغییر گروهی پلی» will change the play of many cards in one press, and one press undoes the LAST such change as one
-- batch. The history (0037) writes one row per card and says nothing that ties the rows of one action together: it has no
-- account and no action. These two columns do — every row the action writes, and every row its undo writes, carries the
-- action's id. Nothing writes one yet: the change itself comes after this.
--
-- WHAT CHANGES, AND ONLY THIS: two nullable columns on card_revisions, NULL on every existing row; two partial indexes; one
-- trigger. No row is moved, rewritten or back-filled, no table rebuilt. Applied to his journal only by `pnpm db:migrate`
-- (D-294), which takes the pre-migration image first.
--
--   batch_id    the action's id, a lower-case uuid, on every row the action and its undo write. Counted in bytes too: length()
--               and GLOB stop at a NUL, so an id with more behind one would read as a uuid.
--   batch_role  CHANGE on the action's row, UNDO on its undo's — at most one of each per (card, batch), by the unique index: so
--               "undone" is a fact of the table, not a count a route infers.
--
-- Only his own edit is one: never a creation (seq 0), never the sync's, a restore's or the system's.
--
-- A ROW WITH A BATCH IS FINAL. A write may join the save before it (an image of that save, D-604) by an UPDATE of its row; joined
-- to a batch row it would fold a later change into what the batch wrote, and the undo would put back the wrong value. The code
-- gives such a write a row of its own; the trigger refuses any UPDATE that touches one. (A REPLACE or a DELETE would go round it:
-- `card-revisions-rewrite.test.ts` holds that no statement in server/ does either.)
--
-- A LATER REBUILD OF card_revisions (D-085's recipe) must carry: both columns with their four CHECKs, both indexes, the trigger,
-- the AUTOINCREMENT's high-water mark (sqlite_sequence: "the last batch" is the one with the greatest id), and the fact that
-- cards.live_revision_id REFERENCES this table (0057). migrate-setup-bulk.integration.test.ts asks each on the latest schema.

ALTER TABLE card_revisions ADD COLUMN batch_id TEXT DEFAULT NULL
  CONSTRAINT card_revision_batch_is_a_uuid
  CHECK ( batch_id IS NULL OR ( typeof(batch_id) = 'text' AND length(batch_id) = 36 AND octet_length(batch_id) = 36
    AND batch_id NOT GLOB '*[^0-9a-f-]*' AND length(replace(batch_id, '-', '')) = 32
    AND substr(batch_id, 9, 1) = '-' AND substr(batch_id, 14, 1) = '-' AND substr(batch_id, 19, 1) = '-' AND substr(batch_id, 24, 1) = '-' ) )
  CONSTRAINT card_revision_batch_is_his_edit
  CHECK ( batch_id IS NULL OR ( actor = 'owner' AND seq > 0 ) );

ALTER TABLE card_revisions ADD COLUMN batch_role TEXT DEFAULT NULL
  CONSTRAINT card_revision_batch_role_is_known
  CHECK ( batch_role IS NULL OR batch_role IN ('CHANGE', 'UNDO') )
  CONSTRAINT card_revision_batch_role_goes_with_its_batch
  CHECK ( (batch_role IS NULL) = (batch_id IS NULL) );

-- One CHANGE and at most one UNDO per card and batch.
CREATE UNIQUE INDEX uq_card_revisions_card_batch_role ON card_revisions(card_id, batch_id, batch_role) WHERE batch_id IS NOT NULL;

-- The undo's read of one batch's rows.
CREATE INDEX idx_card_revisions_batch ON card_revisions(batch_id) WHERE batch_id IS NOT NULL;

CREATE TRIGGER card_revisions_batch_rows_are_final
BEFORE UPDATE ON card_revisions
WHEN OLD.batch_id IS NOT NULL OR NEW.batch_id IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'card_revisions: a row of a bulk change is final — a later write gets its own row');
END;
