-- ANALYTICS-1 — the read-only views every analytic read goes through (D-792, D-793).
--
-- TEMP views: they live in the connection that runs this file and are never written into the journal's file. A
-- persistent view would be a write to `data/hamrah.db`, would ride along in every backup, and would make SQLite refuse
-- the `ALTER TABLE x_new RENAME TO x` of a table-rebuild migration (0045's shape) while it named `x`.
--
-- What is here is the FROZEN half of each dataset: which rows exist, and the columns read as stored. Every figure
-- derived on read (net, R, risk, excursion, the entry stamps, a plan's state) is added by `derive/` from the one
-- function the card itself uses — never a second implementation here. `columns/` documents every column of both halves.
--
-- Rules held here: soft-deleted cards are never a row; a price or a volume is a decimal string printed from its scaled
-- integer by integer division and remainder (no float, ever); a missing figure is NULL, never 0. The decimal expression
-- is spelled out per column because SQLite has no functions of its own; `views.integration.test.ts` holds every one of
-- them equal to `formatScaled` and round-tripping through `parseScaled`.
--
-- No card kind is named here (ARCHITECTURE.md §3): `{{TRADE_KINDS}}` and `{{PLAN_KINDS}}` are filled in by
-- `install.ts` from the registry, through the same `isTrade` / `isPlan` the derived half picks its rows with.
--
-- `actor` is ONE definition (`{{ACTOR}}`, `install.ts`): MECHANICAL for a row of the simulator's mechanical player's twin
-- account (SIM-4, `sim_players`, 0055), OWNER for every other — so a mechanical row is never counted as his, in any view.
-- It was last in every view when SIM-4 added it; a column added since follows it (C6: no column ever moves).

DROP VIEW IF EXISTS temp.v_trades_enriched;
CREATE TEMP VIEW v_trades_enriched AS
SELECT
  c.id                                                    AS card_id,
  c.account_id                                            AS account_id,
  CASE a.account_type WHEN 'SIM' THEN 'SIM' ELSE 'WORK' END AS mode,
  a.currency                                              AS currency,
  c.day                                                   AS journal_day,
  c.occurred_at                                           AS occurred_at,
  c.symbol                                                AS symbol,
  c.direction                                             AS direction,
  c.timeframe                                             AS timeframe,
  CASE WHEN c.entry_price_scaled IS NULL OR i.price_scale IS NULL THEN NULL WHEN i.price_scale = 1 THEN printf('%d', c.entry_price_scaled)
       ELSE printf('%s%d.%0*d', iif(c.entry_price_scaled < 0, '-', ''), abs(c.entry_price_scaled) / i.price_scale, length(i.price_scale) - 1, abs(c.entry_price_scaled) % i.price_scale) END AS entry,
  CASE WHEN c.stop_price_scaled IS NULL OR i.price_scale IS NULL THEN NULL WHEN i.price_scale = 1 THEN printf('%d', c.stop_price_scaled)
       ELSE printf('%s%d.%0*d', iif(c.stop_price_scaled < 0, '-', ''), abs(c.stop_price_scaled) / i.price_scale, length(i.price_scale) - 1, abs(c.stop_price_scaled) % i.price_scale) END AS stop,
  CASE WHEN c.target_price_scaled IS NULL OR i.price_scale IS NULL THEN NULL WHEN i.price_scale = 1 THEN printf('%d', c.target_price_scaled)
       ELSE printf('%s%d.%0*d', iif(c.target_price_scaled < 0, '-', ''), abs(c.target_price_scaled) / i.price_scale, length(i.price_scale) - 1, abs(c.target_price_scaled) % i.price_scale) END AS target,
  CASE WHEN c.avg_exit_price_scaled IS NULL OR i.price_scale IS NULL THEN NULL WHEN i.price_scale = 1 THEN printf('%d', c.avg_exit_price_scaled)
       ELSE printf('%s%d.%0*d', iif(c.avg_exit_price_scaled < 0, '-', ''), abs(c.avg_exit_price_scaled) / i.price_scale, length(i.price_scale) - 1, abs(c.avg_exit_price_scaled) % i.price_scale) END AS exit,
  CASE WHEN c.volume_lots_hundredths IS NULL THEN NULL
       ELSE printf('%d.%02d', c.volume_lots_hundredths / 100, c.volume_lots_hundredths % 100) END AS lots,
  c.from_plan_card_id                                     AS from_plan_card_id,
  p.entry_type                                            AS entry_type,
  (SELECT group_concat(coalesce(r.exit_reason, '-'), ' ' ORDER BY r.occurred_at, r.id) FROM cards r
    WHERE r.settles_card_id = c.id AND r.deleted_at IS NULL)  AS exit_reason,
  (SELECT group_concat(coalesce(r.exit_why, '-'), ' ' ORDER BY r.occurred_at, r.id) FROM cards r
    WHERE r.settles_card_id = c.id AND r.deleted_at IS NULL)  AS exit_why,
  (SELECT group_concat(t.value, ' ') FROM json_each(c.mistake_tags) t) AS mistake_tags,
  c.pyramid_id                                            AS pyramid_id,
  c.leg_index                                             AS leg_index,
  c.grade                                                 AS grade,
  -- SIG-A engine (D-860): when its plan's invalidation fired, as an instant — beside the exit, "invalidated before exit" or "held".
  (SELECT strftime('%Y-%m-%dT%H:%M:%SZ', e.fired_time - e.broker_offset_minutes * 60, 'unixepoch') FROM plan_condition_events e WHERE e.card_id = c.from_plan_card_id AND e.condition = 'INVALIDATION') AS plan_invalidated_at,
  {{ACTOR}}                                               AS actor,
  -- STATS-1A (D-895): his «طبق پلن بودم؟», after `actor` as every new column is (C6).
  c.plan_adherence                                        AS plan_adherence,
  -- SMB7-B (D-935): his five context answers after the open, written once (0060) — NULL: never asked, never back-filled.
  x.fresh_move                                            AS context_fresh_move,
  x.volume                                                AS context_volume,
  x.institutions                                          AS context_institutions,
  x.catalyst                                              AS context_catalyst,
  x.strength                                              AS context_strength,
  -- GREEN-4 (D-983): how its opening order was placed, MetaTrader's word — after the context answers (C6).
  c.order_type                                            AS order_type,
  -- HOUG-1 (D-1024): what brought him in, answered once after the close (0076), on the position's first leg — NULL: not asked or not answered.
  et.entry_trigger                                        AS entry_trigger,
  -- HOUG-1 item 8 (D-1027): his own tags on the card, one per line in his order — a tag's name holds no line break (0036).
  (SELECT group_concat(g.name, char(10) ORDER BY g.sort_order, g.id) FROM card_tags ct JOIN tags g ON g.id = ct.tag_id WHERE ct.card_id = c.id) AS tags,
  -- PLAN-PARTS-2 (D-1243): which half of a two-target plan its order was — the ledger's own, by the position the EA said it opened.
  (SELECT o.part FROM executor_orders o WHERE o.account_id = c.account_id AND o.position_ticket = c.mt5_position_ticket AND o.part IS NOT NULL
    ORDER BY unixepoch(o.created_at, 'subsec') DESC, o.id DESC LIMIT 1) AS order_part
FROM cards c
JOIN accounts a ON a.id = c.account_id
LEFT JOIN instruments i ON i.account_id = c.account_id AND i.symbol = c.symbol
LEFT JOIN cards p ON p.id = c.from_plan_card_id AND p.deleted_at IS NULL
LEFT JOIN trade_context_answers x ON x.card_id = c.id
LEFT JOIN entry_triggers et ON et.card_id = c.id
WHERE c.kind IN ({{TRADE_KINDS}}) AND c.deleted_at IS NULL;

DROP VIEW IF EXISTS temp.v_plans_enriched;
CREATE TEMP VIEW v_plans_enriched AS
SELECT
  c.id                                                    AS card_id,
  c.account_id                                            AS account_id,
  CASE a.account_type WHEN 'SIM' THEN 'SIM' ELSE 'WORK' END AS mode,
  a.currency                                              AS currency,
  c.day                                                   AS journal_day,
  c.occurred_at                                           AS occurred_at,
  c.symbol                                                AS symbol,
  c.direction                                             AS direction,
  c.timeframe                                             AS timeframe,
  CASE WHEN c.entry_price_scaled IS NULL OR i.price_scale IS NULL THEN NULL WHEN i.price_scale = 1 THEN printf('%d', c.entry_price_scaled)
       ELSE printf('%s%d.%0*d', iif(c.entry_price_scaled < 0, '-', ''), abs(c.entry_price_scaled) / i.price_scale, length(i.price_scale) - 1, abs(c.entry_price_scaled) % i.price_scale) END AS entry,
  CASE WHEN c.stop_price_scaled IS NULL OR i.price_scale IS NULL THEN NULL WHEN i.price_scale = 1 THEN printf('%d', c.stop_price_scaled)
       ELSE printf('%s%d.%0*d', iif(c.stop_price_scaled < 0, '-', ''), abs(c.stop_price_scaled) / i.price_scale, length(i.price_scale) - 1, abs(c.stop_price_scaled) % i.price_scale) END AS stop,
  CASE WHEN c.target_price_scaled IS NULL OR i.price_scale IS NULL THEN NULL WHEN i.price_scale = 1 THEN printf('%d', c.target_price_scaled)
       ELSE printf('%s%d.%0*d', iif(c.target_price_scaled < 0, '-', ''), abs(c.target_price_scaled) / i.price_scale, length(i.price_scale) - 1, abs(c.target_price_scaled) % i.price_scale) END AS target,
  CASE WHEN c.volume_lots_hundredths IS NULL THEN NULL
       ELSE printf('%d.%02d', c.volume_lots_hundredths / 100, c.volume_lots_hundredths % 100) END AS lots,
  c.entry_type                                            AS entry_type,
  c.plan_source                                           AS plan_source,
  pc.source                                               AS closure_source,
  pc.order_state                                          AS closure_order_state,
  pc.closed_at                                            AS closed_at,
  sw.choice                                               AS sweep_choice,
  sw.actor                                                AS sweep_actor,
  sw.broker_day                                           AS sweep_broker_day,
  sw.at                                                   AS sweep_at,
  c.missed_at                                             AS missed_at,
  c.hypo_outcome                                          AS hypo_outcome,
  c.hypo_at                                               AS hypo_at,
  c.grade                                                 AS grade,
  -- PLAN-3 (S6): the cycle's two times, from stamps written once — the analysis it was drawn from, and its first send.
  unixepoch(c.created_at) - unixepoch(an.created_at)      AS analysis_to_plan_s,
  (SELECT min(unixepoch(o.created_at)) FROM executor_orders o WHERE o.plan_card_id = c.id) - unixepoch(c.created_at) AS plan_to_send_s,
  (SELECT count(*) FROM cards t WHERE t.from_plan_card_id = c.id AND t.kind IN ({{TRADE_KINDS}}) AND t.deleted_at IS NULL) AS trades_n,
  -- SIG-A engine (D-860): Claude's blind label, written once from the plan as first saved — never a weight or a grade.
  ql.label                                                AS ai_label,
  ql.why                                                  AS ai_label_why,
  -- SIG-A engine (D-860): when its invalidation fired, as an instant (UTC); one per plan, never changed.
  (SELECT strftime('%Y-%m-%dT%H:%M:%SZ', e.fired_time - e.broker_offset_minutes * 60, 'unixepoch') FROM plan_condition_events e WHERE e.card_id = c.id AND e.condition = 'INVALIDATION') AS invalidated_at,
  {{ACTOR}}                                               AS actor,
  -- UX-8 (0068, D-978): the form's 1R target, and a prep plan's «تریگر زد» — after `actor`, as every new column is (C6).
  c.target_rule                                           AS target_rule,
  c.triggered_at                                          AS triggered_at,
  -- PLAN-PARTS-2 (0096, D-1243): the second half's target and the first half's lots — `target` and `lots` stay the first target and the total.
  CASE WHEN c.target2_price_scaled IS NULL OR i.price_scale IS NULL THEN NULL WHEN i.price_scale = 1 THEN printf('%d', c.target2_price_scaled)
       ELSE printf('%s%d.%0*d', iif(c.target2_price_scaled < 0, '-', ''), abs(c.target2_price_scaled) / i.price_scale, length(i.price_scale) - 1, abs(c.target2_price_scaled) % i.price_scale) END AS target2,
  CASE WHEN c.part1_lots_hundredths IS NULL THEN NULL
       ELSE printf('%d.%02d', c.part1_lots_hundredths / 100, c.part1_lots_hundredths % 100) END AS part1_lots
FROM cards c
JOIN accounts a ON a.id = c.account_id
LEFT JOIN instruments i ON i.account_id = c.account_id AND i.symbol = c.symbol
LEFT JOIN plan_closures pc ON pc.card_id = c.id
LEFT JOIN cards an ON an.id = c.analysis_card_id AND an.deleted_at IS NULL
LEFT JOIN ai_quality_labels ql ON ql.card_id = c.id
-- The latest sweep of the plan: its last broker day, which is also its last decision (one row per plan and day).
LEFT JOIN plan_sweeps sw ON sw.card_id = c.id
  AND sw.broker_day = (SELECT max(s2.broker_day) FROM plan_sweeps s2 WHERE s2.card_id = c.id)
WHERE c.kind IN ({{PLAN_KINDS}}) AND c.deleted_at IS NULL;

DROP VIEW IF EXISTS temp.v_days;
CREATE TEMP VIEW v_days AS
SELECT
  d.account_id                                            AS account_id,
  CASE a.account_type WHEN 'SIM' THEN 'SIM' ELSE 'WORK' END AS mode,
  a.currency                                              AS currency,
  d.day                                                   AS journal_day,
  (SELECT m.mood FROM day_moods m WHERE m.account_id = d.account_id AND m.broker_day = d.day ORDER BY unixepoch(m.at, 'subsec'), m.rowid LIMIT 1) AS mood_first,
  (SELECT m.mood FROM day_moods m WHERE m.account_id = d.account_id AND m.broker_day = d.day ORDER BY unixepoch(m.at, 'subsec') DESC, m.rowid DESC LIMIT 1) AS mood_last,
  e.ended_by                                              AS day_end_by,
  e.ended_at                                              AS day_end_at,
  {{ACTOR}}                                               AS actor
-- A day is a journal day while it holds a card the page shows: a #live whose trade is in the bin is hidden with it (LIVE-1).
FROM (SELECT DISTINCT account_id, day FROM cards
       WHERE deleted_at IS NULL
         AND (live_of_card_id IS NULL OR live_of_card_id NOT IN (SELECT id FROM cards WHERE deleted_at IS NOT NULL))) d
JOIN accounts a ON a.id = d.account_id
LEFT JOIN day_ends e ON e.account_id = d.account_id AND e.broker_day = d.day;

-- SIG-A's shadow signals (0052), each with Claude's blind label (0053, D-860) — what STATS-1 reports realised R by AI
-- label from, beside the plans'. A signal's journal day is its broker day: an account with a login files its days so (D-541).
DROP VIEW IF EXISTS temp.v_signals;
CREATE TEMP VIEW v_signals AS
SELECT
  s.id                                                    AS signal_id,
  s.account_id                                            AS account_id,
  CASE a.account_type WHEN 'SIM' THEN 'SIM' ELSE 'WORK' END AS mode,
  s.broker_day                                            AS journal_day,
  s.symbol                                                AS symbol,
  s.side                                                  AS side,
  strftime('%Y-%m-%dT%H:%M', s.signal_time, 'unixepoch')  AS signal_time,
  CASE WHEN s.price_scale = 1 THEN printf('%d', s.e1_scaled) ELSE printf('%d.%0*d', s.e1_scaled / s.price_scale, length(s.price_scale) - 1, s.e1_scaled % s.price_scale) END AS e1,
  CASE WHEN s.price_scale = 1 THEN printf('%d', s.sl_scaled) ELSE printf('%d.%0*d', s.sl_scaled / s.price_scale, length(s.price_scale) - 1, s.sl_scaled % s.price_scale) END AS sl,
  CASE WHEN s.price_scale = 1 THEN printf('%d', s.tp_scaled) ELSE printf('%d.%0*d', s.tp_scaled / s.price_scale, length(s.price_scale) - 1, s.tp_scaled % s.price_scale) END AS tp,
  CASE WHEN s.price_scale = 1 THEN printf('%d', s.atr_scaled) ELSE printf('%d.%0*d', s.atr_scaled / s.price_scale, length(s.price_scale) - 1, s.atr_scaled % s.price_scale) END AS atr,
  s.context_in_force                                      AS context_in_force,
  s.news_blocked                                          AS news_blocked,
  s.status                                                AS status,
  s.detected_at                                           AS detected_at,
  ql.label                                                AS ai_label,
  ql.why                                                  AS ai_label_why,
  {{ACTOR}}                                               AS actor
FROM signals s
JOIN accounts a ON a.id = s.account_id
LEFT JOIN ai_quality_labels ql ON ql.signal_id = s.id;

-- BRK-1's snapshot of every live #plan and #trade (0054, D-867…D-872), filled once from closed bars, the calendar and the
-- clock — and BRK-2's outcome, which rides in the same row (empty until BRK-2 writes it). A row still pending has its
-- moment and nothing else. Every threshold among these is a ratio or an ATR multiple, never a price-unit constant (R3),
-- and every bar it read had closed by its moment (R4). Prices print at the row's own scale; `as_of` was added last (C6).
DROP VIEW IF EXISTS temp.v_breakouts;
CREATE TEMP VIEW v_breakouts AS
SELECT
  b.card_id                                               AS card_id,
  b.account_id                                            AS account_id,
  CASE a.account_type WHEN 'SIM' THEN 'SIM' ELSE 'WORK' END AS mode,
  c.day                                                   AS journal_day,
  c.kind                                                  AS kind,
  CASE WHEN b.brk_level_scaled IS NULL OR b.price_scale IS NULL THEN NULL WHEN b.price_scale = 1 THEN printf('%d', b.brk_level_scaled)
       ELSE printf('%d.%0*d', b.brk_level_scaled / b.price_scale, length(b.price_scale) - 1, b.brk_level_scaled % b.price_scale) END AS brk_level,
  b.brk_level_source                                      AS brk_level_source,
  b.brk_touch_count                                       AS brk_touch_count,
  b.brk_compression_bp                                    AS brk_compression_bp,
  b.brk_overlap_bp                                        AS brk_overlap_bp,
  b.brk_approach                                          AS brk_approach,
  b.brk_bar_body_bp                                       AS brk_bar_body_bp,
  b.brk_bar_size_bp                                       AS brk_bar_size_bp,
  CASE WHEN b.brk_room_r_hundredths IS NULL THEN NULL
       ELSE printf('%d.%02d', b.brk_room_r_hundredths / 100, b.brk_room_r_hundredths % 100) END AS brk_room_r,
  b.brk_session                                           AS brk_session,
  b.brk_news_minutes                                      AS brk_news_minutes,
  CASE WHEN b.brk_atr_scaled IS NULL OR b.price_scale IS NULL THEN NULL WHEN b.price_scale = 1 THEN printf('%d', b.brk_atr_scaled)
       ELSE printf('%d.%0*d', b.brk_atr_scaled / b.price_scale, length(b.price_scale) - 1, b.brk_atr_scaled % b.price_scale) END AS brk_atr,
  strftime('%Y-%m-%dT%H:%M:%SZ', b.brk_computed_at)       AS brk_computed_at,
  b.brk_outcome                                           AS brk_outcome,
  strftime('%Y-%m-%dT%H:%M:%SZ', b.brk_outcome_at)        AS brk_outcome_at,
  CASE WHEN b.brk_mfe_r_hundredths IS NULL THEN NULL
       ELSE printf('%s%d.%02d', iif(b.brk_mfe_r_hundredths < 0, '-', ''), abs(b.brk_mfe_r_hundredths) / 100, abs(b.brk_mfe_r_hundredths) % 100) END AS brk_mfe_r,
  CASE WHEN b.brk_atr_at_stamp_scaled IS NULL OR b.price_scale IS NULL THEN NULL WHEN b.price_scale = 1 THEN printf('%d', b.brk_atr_at_stamp_scaled)
       ELSE printf('%d.%0*d', b.brk_atr_at_stamp_scaled / b.price_scale, length(b.price_scale) - 1, b.brk_atr_at_stamp_scaled % b.price_scale) END AS brk_atr_at_stamp,
  strftime('%Y-%m-%dT%H:%M:%SZ', b.as_of)                 AS as_of,
  {{ACTOR}}                                               AS actor
FROM breakout_snapshots b
JOIN cards c ON c.id = b.card_id AND c.deleted_at IS NULL
JOIN accounts a ON a.id = b.account_id;
