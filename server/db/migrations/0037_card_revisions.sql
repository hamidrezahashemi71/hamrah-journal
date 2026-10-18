-- 0037 — every card's edit history (FIELD-1E; owner's brief of 2026-10-18, D-601…).
--
-- Migrations are APPEND-ONLY: never edit a file that has been applied; add the next one.
--
-- WHY. A card he typed can be changed later — by him, by the day sync filling a blank, by a broker closing his plan —
-- and nothing said what it read before, or who changed it. The history records that, read-only: nothing ever puts a
-- value back from it (SPEC §2's exception, D-601).
--
-- WHAT CHANGES, AND NOTHING ELSE. One new table, filled once from the cards already there. No table is rebuilt, no row
-- is deleted, and no value a journal already holds is changed. Applied to his journal only by `pnpm db:migrate`
-- (D-294), which takes the pre-migration image first (D-261b).
--
-- ## `card_revisions` — one row per save that changed something (D-602)
--
-- Appended by the repository, inside the same transaction as the write it describes, through one helper
-- (`appendRevision`, `server/repository/card-revisions.ts`); a save that changed nothing appends nothing. Goes with its
-- card (ON DELETE CASCADE): a card in the bin keeps its history, a card destroyed for good — or with its account —
-- takes it with it.
--
--   id              an integer, in the order rows were written; never reused (AUTOINCREMENT), so an id the form holds
--                   for "this save" can never come to name another card's row
--   at              when, in UTC (`…Z`)
--   actor           owner (his form, his presses) · sync (the day sync, the automatic recording) · restore (a revision
--                   0 a restore had to supply) · system (this backfill, the automatic screenshots)
--   changes         a JSON array of {field, from, to} — each side the value as the card stored it
--   images_added    a JSON array of {path, name}: the image's file under data/media/ and the name it came with
--   images_removed  the same, for images taken off
--   seq             per card: 0 is the creation, and holds the card's first values; 1, 2, … the saves after it

CREATE TABLE card_revisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,

  card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,

  at TEXT NOT NULL
  CONSTRAINT card_revision_at_is_utc
  CHECK ( unixepoch(at) IS NOT NULL AND at GLOB '*Z' ),

  actor TEXT NOT NULL
  CONSTRAINT card_revision_actor_is_known
  CHECK ( actor IN ('owner', 'sync', 'restore', 'system') ),

  changes TEXT NOT NULL
  CONSTRAINT card_revision_changes_is_an_array
  CHECK ( json_valid(changes) AND json_type(changes) = 'array' ),

  images_added TEXT NOT NULL
  CONSTRAINT card_revision_images_added_is_an_array
  CHECK ( json_valid(images_added) AND json_type(images_added) = 'array' ),

  images_removed TEXT NOT NULL
  CONSTRAINT card_revision_images_removed_is_an_array
  CHECK ( json_valid(images_removed) AND json_type(images_removed) = 'array' ),

  seq INTEGER NOT NULL
  CONSTRAINT card_revision_seq_is_a_place
  CHECK ( typeof(seq) = 'integer' AND seq >= 0 ),

  -- A save that changed nothing writes no row: only the creation may be empty (a card with nothing typed in it).
  CONSTRAINT card_revision_after_creation_changes_something
  CHECK ( seq = 0 OR json_array_length(changes) + json_array_length(images_added) + json_array_length(images_removed) > 0 )
);

CREATE UNIQUE INDEX uq_card_revisions_card_seq ON card_revisions(card_id, seq);

-- ## The backfill — every card already in the journal gets its revision 0 (owner's ruling, plan dialog)
--
-- From its CURRENT values (what it held before is not known), dated its `created_at`, actor `system`; cards in the bin
-- too, since they may come back. `changes` lists every watched field that holds a value, in the order of
-- `TRACKED_FIELDS` (`shared/card-revisions/fields.ts`), by the same rule as `initialChanges`: no value is NULL, an
-- empty or blank text, or an empty JSON list or object. `migrate-card-revisions.integration.test.ts` holds this
-- statement equal to the TypeScript, card for card. Its images are the card's images, in their order.

INSERT INTO card_revisions (card_id, at, actor, changes, images_added, images_removed, seq)
SELECT
  c.id,
  strftime('%Y-%m-%dT%H:%M:%fZ', c.created_at),
  'system',
  (SELECT json_group_array(json(e.value) ORDER BY e.key)
     FROM json_each(json_array(
      json_object('field', 'day', 'from', NULL, 'to', c.day),
      json_object('field', 'occurred_at', 'from', NULL, 'to', c.occurred_at),
      json_object('field', 'timeframe', 'from', NULL, 'to', c.timeframe),
      json_object('field', 'body', 'from', NULL, 'to', c.body),
      json_object('field', 'profit_minor', 'from', NULL, 'to', c.profit_minor),
      json_object('field', 'loss_minor', 'from', NULL, 'to', c.loss_minor),
      json_object('field', 'symbol', 'from', NULL, 'to', c.symbol),
      json_object('field', 'direction', 'from', NULL, 'to', c.direction),
      json_object('field', 'entry_price_scaled', 'from', NULL, 'to', c.entry_price_scaled),
      json_object('field', 'stop_price_scaled', 'from', NULL, 'to', c.stop_price_scaled),
      json_object('field', 'target_price_scaled', 'from', NULL, 'to', c.target_price_scaled),
      json_object('field', 'volume_lots_hundredths', 'from', NULL, 'to', c.volume_lots_hundredths),
      json_object('field', 'risk_input_mode', 'from', NULL, 'to', c.risk_input_mode),
      json_object('field', 'risk_pct_bp', 'from', NULL, 'to', c.risk_pct_bp),
      json_object('field', 'plan_source', 'from', NULL, 'to', c.plan_source),
      json_object('field', 'from_plan_card_id', 'from', NULL, 'to', c.from_plan_card_id),
      json_object('field', 'settles_card_id', 'from', NULL, 'to', c.settles_card_id),
      json_object('field', 'mt5_ticket', 'from', NULL, 'to', c.mt5_ticket),
      json_object('field', 'commission_minor', 'from', NULL, 'to', c.commission_minor),
      json_object('field', 'swap_minor', 'from', NULL, 'to', c.swap_minor),
      json_object('field', 'mt5_broker_time', 'from', NULL, 'to', c.mt5_broker_time),
      json_object('field', 'amount_minor', 'from', NULL, 'to', c.amount_minor),
      json_object('field', 'stop_source', 'from', NULL, 'to', c.stop_source),
      json_object('field', 'stop_set_broker_time', 'from', NULL, 'to', c.stop_set_broker_time),
      json_object('field', 'startup_stop_scaled', 'from', NULL, 'to', c.startup_stop_scaled),
      json_object('field', 'startup_target_scaled', 'from', NULL, 'to', c.startup_target_scaled),
      json_object('field', 'close_stop_scaled', 'from', NULL, 'to', c.close_stop_scaled),
      json_object('field', 'close_target_scaled', 'from', NULL, 'to', c.close_target_scaled),
      json_object('field', 'pyramid_id', 'from', NULL, 'to', c.pyramid_id),
      json_object('field', 'leg_index', 'from', NULL, 'to', c.leg_index),
      json_object('field', 'setup_id', 'from', NULL, 'to', c.setup_id),
      json_object('field', 'checklist_answers', 'from', NULL, 'to', json(c.checklist_answers)),
      json_object('field', 'plan_adherence', 'from', NULL, 'to', c.plan_adherence),
      json_object('field', 'mistake_tags', 'from', NULL, 'to', json(c.mistake_tags)),
      json_object('field', 'mt5_position_ticket', 'from', NULL, 'to', c.mt5_position_ticket),
      json_object('field', 'exit_price_scaled', 'from', NULL, 'to', c.exit_price_scaled),
      json_object('field', 'exit_price_scale', 'from', NULL, 'to', c.exit_price_scale),
      json_object('field', 'exit_reason', 'from', NULL, 'to', c.exit_reason),
      json_object('field', 'author', 'from', NULL, 'to', c.author),
      json_object('field', 'author_source_id', 'from', NULL, 'to', c.author_source_id),
      json_object('field', 'copied_from_account', 'from', NULL, 'to', c.copied_from_account),
      json_object('field', 'copied_from_day', 'from', NULL, 'to', c.copied_from_day),
      json_object('field', 'mfe_price_scaled', 'from', NULL, 'to', c.mfe_price_scaled),
      json_object('field', 'mae_price_scaled', 'from', NULL, 'to', c.mae_price_scaled),
      json_object('field', 'avg_exit_price_scaled', 'from', NULL, 'to', c.avg_exit_price_scaled),
      json_object('field', 'excursion_timeframe', 'from', NULL, 'to', c.excursion_timeframe),
      json_object('field', 'closed_volume_lots_hundredths', 'from', NULL, 'to', c.closed_volume_lots_hundredths),
      json_object('field', 'scenario_label', 'from', NULL, 'to', c.scenario_label),
      json_object('field', 'analysis_card_id', 'from', NULL, 'to', c.analysis_card_id)
     )) AS e
    WHERE json_type(e.value, '$.to') <> 'null'
      AND NOT (json_type(e.value, '$.to') = 'text' AND trim(json_extract(e.value, '$.to'), char(32, 9, 10, 13)) = '')
      AND NOT (json_type(e.value, '$.to') IN ('array', 'object') AND (SELECT COUNT(*) FROM json_each(e.value, '$.to')) = 0)),
  (SELECT json_group_array(json_object('path', i.file_path, 'name', i.original_name) ORDER BY i.sort_index, i.id)
     FROM card_images AS i
    WHERE i.card_id = c.id),
  '[]',
  0
FROM cards AS c
ORDER BY unixepoch(c.created_at, 'subsec'), c.id;
