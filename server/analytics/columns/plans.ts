import { ACTOR, IDENTITY, priceColumn, UNIT, type ColumnDoc } from './column.ts'

/**
 * `v_plans_enriched` — one row per live #plan, **taken or not**. The untaken ones are first-class rows on purpose: what he
 * anticipated and did not act on is the unbiased sample of his anticipation, which the taken trades alone cannot be.
 */
export const PLAN_COLUMNS: readonly ColumnDoc[] = [
  ...IDENTITY,
  { name: 'symbol', unit: UNIT.text, source: 'cards.symbol', origin: 'frozen', nullMeans: 'not said' },
  { name: 'direction', unit: 'LONG or SHORT', source: 'cards.direction', origin: 'frozen', nullMeans: 'not said' },
  { name: 'timeframe', unit: UNIT.text, source: 'cards.timeframe', origin: 'frozen', nullMeans: 'not said' },
  priceColumn('entry', 'entry_price_scaled'),
  priceColumn('stop', 'stop_price_scaled'),
  priceColumn('target', 'target_price_scaled'),
  { name: 'lots', unit: UNIT.lots, source: 'cards.volume_lots_hundredths ÷ 100', origin: 'frozen', nullMeans: 'not set' },
  { name: 'risk_at_entry', unit: UNIT.money, source: 'initialRiskMinor (shared/trade-outcome.ts): the money between the plan\'s entry and stop, at its volume', origin: 'derived', nullMeans: 'no stop, no volume, or no definition of the symbol — never 0', rule: 'R5' },
  { name: 'setup', unit: 'setup name and version; Main = the built-in play, his main path (never "no setup")', source: 'cards.setup_id, named by setupName', origin: 'derived', nullMeans: 'no setup named' },
  { name: 'entry_type', unit: 'SP2L_E1 … OTHER (GREEN-3)', source: 'cards.entry_type', origin: 'frozen', nullMeans: 'not said' },
  { name: 'plan_source', unit: 'PENDING_ORDER or OPEN_POSITION', source: 'cards.plan_source', origin: 'frozen', nullMeans: 'written by hand, from no order' },
  { name: 'state', unit: 'filled, closed, not_taken, open or missed', source: 'planFacts (server/domain/day-review/plans.ts) — the state the card shows: a trade recorded from it, a closure, a filled either/or alternative, his «از دست رفت»', origin: 'derived', nullMeans: 'never empty' },
  { name: 'outcome', unit: 'open, not_read, target, stop, other or mixed', source: 'planOutcome: how its trade\'s closes ended, by MetaTrader\'s reasons', origin: 'derived', nullMeans: 'the plan did not fill' },
  { name: 'trades_n', unit: UNIT.count, source: 'live #trade cards recorded from it (cards.from_plan_card_id)', origin: 'frozen', nullMeans: 'never empty; 0 is untaken' },
  { name: 'closure_source', unit: 'BROKER, WITHDRAWN, EXPIRED (its time ran out — his press or the journal\'s), LAPSED (it closed by itself; 0077) or STRUCTURAL (its structural cancel was touched — a plan never placed; 0079)', source: 'plan_closures.source', origin: 'frozen', nullMeans: 'not closed' },
  { name: 'closure_order_state', unit: 'CANCELED, EXPIRED or REJECTED', source: 'plan_closures.order_state — what the broker did to its order', origin: 'frozen', nullMeans: 'not closed by the broker, or not said' },
  { name: 'closed_at', unit: UNIT.instant, source: 'plan_closures.closed_at', origin: 'frozen', nullMeans: 'not closed' },
  { name: 'sweep_choice', unit: 'WITHDRAWN, MISSED or KEPT', source: 'plan_sweeps.choice of its latest sweep (the plan sweep: the next morning\'s decision of a plan left open)', origin: 'frozen', nullMeans: 'never swept' },
  { name: 'sweep_actor', unit: 'owner or system', source: 'plan_sweeps.actor of that sweep', origin: 'frozen', nullMeans: 'never swept' },
  { name: 'sweep_broker_day', unit: UNIT.day, source: 'plan_sweeps.broker_day of that sweep', origin: 'frozen', nullMeans: 'never swept' },
  { name: 'sweep_at', unit: UNIT.instant, source: 'plan_sweeps.at of that sweep', origin: 'frozen', nullMeans: 'never swept' },
  { name: 'missed_at', unit: UNIT.utc, source: 'cards.missed_at — when he marked it «از دست رفت» (GREEN-3)', origin: 'frozen', nullMeans: 'not marked missed' },
  { name: 'hypo_outcome', unit: 'TARGET, STOP, NEITHER or AMBIGUOUS', source: 'cards.hypo_outcome — what the missed plan would have done by the broker day\'s M1 bars', origin: 'frozen', nullMeans: 'not missed, or not read (no bars, no levels, day not over)' },
  { name: 'hypo_at', unit: UNIT.utc, source: 'cards.hypo_at — the bar that decided it', origin: 'frozen', nullMeans: 'no hypo_outcome' },
  { name: 'grade', unit: 'A, B or C (D-837)', source: 'cards.grade — by rule from the context and the news, or his', origin: 'frozen', nullMeans: 'no grade: no context called, or a plan from before 0051' },
  { name: 'analysis_to_plan_s', unit: UNIT.seconds, source: 'cards.created_at of the plan − cards.created_at of its analysis_card_id (D-838, S6)', origin: 'frozen', nullMeans: 'drawn from no analysis, or that analysis deleted' },
  { name: 'plan_to_send_s', unit: UNIT.seconds, source: 'the first executor_orders.created_at of the plan − its cards.created_at (D-838, S6)', origin: 'frozen', nullMeans: 'never sent from the journal' },
  { name: 'ai_label', unit: 'HIGH or LOW', source: 'ai_quality_labels.label — the blind label Claude wrote once from the plan as first saved, never with its outcome in view (SIG-A engine, D-860)', origin: 'frozen', nullMeans: 'not labelled: no call that day, or the plan left out of it' },
  { name: 'ai_label_why', unit: UNIT.text, source: 'ai_quality_labels.why — its one sentence', origin: 'frozen', nullMeans: 'not labelled' },
  { name: 'invalidated_at', unit: UNIT.utc, source: 'plan_condition_events (INVALIDATION).fired_time − broker_offset_minutes — the close or trade beyond its level that fired its invalidation rule (SIG-A engine, D-860)', origin: 'frozen', nullMeans: 'not invalidated: no rule, or the market never met it while the plan was watched' },
  ACTOR, // who played the row (SIM-4)
  // UX-8 (D-978) — after `actor`, as every new column is (C6).
  { name: 'target_rule', unit: 'AUTO_1R', source: 'cards.target_rule — the target was the plan form\'s 1R price, 2·entry − stop, and nothing he typed (0068, the owner\'s ruling of 2026-11-10)', origin: 'frozen', nullMeans: 'a target he typed or a derivation gave, or none' },
  { name: 'triggered_at', unit: UNIT.utc, source: 'cards.triggered_at — his «تریگر زد» on a plan made from a prep level, before which it could not be sent (0068)', origin: 'frozen', nullMeans: 'not a prep plan, or its trigger never pressed' },
  // PLAY-1A (D-991, D-994) — after `triggered_at`, as every new column is (C6).
  { name: 'setup_name', unit: 'the setup\'s name — the play; Main = the built-in play, his main path (never "no setup")', source: 'cards.setup_id, its setup\'s name alone (setupParts)', origin: 'derived', nullMeans: 'no setup named' },
  { name: 'setup_version', unit: UNIT.text, source: 'the same setup\'s version label', origin: 'derived', nullMeans: 'no setup named, or «Main» (the built-in has no version)' },
  { name: 'hypo_r', unit: UNIT.r, source: 'hypoRHundredths (shared/hypo-r.ts): the missed plan\'s HYPOTHETICAL R by its own prices — TARGET + |target − entry| ÷ |entry − stop|, STOP −1; never a trade\'s R and never money', origin: 'derived', nullMeans: 'not missed, no verdict, NEITHER (never filled, or filled and neither level by the day\'s end — the bars cannot tell) or AMBIGUOUS; or TARGET on a two-target plan, whose second half was never read — never 0. Its STOP is still −1: averaging this column, leave out every row with part1_lots set' },
  // PLAN-PARTS-2 (D-1243) — after `hypo_r`, as every new column is (C6). A one-target plan's are both empty.
  { ...priceColumn('target2', 'target2_price_scaled — the SECOND half\'s target; `target` is the first half\'s'), nullMeans: 'a one-target plan, or the account defines no such symbol' },
  { name: 'part1_lots', unit: UNIT.lots, source: 'cards.part1_lots_hundredths ÷ 100 — the FIRST half\'s lots; `lots` is the plan\'s total, so the second half is lots − part1_lots', origin: 'frozen', nullMeans: 'a one-target plan' },
]
