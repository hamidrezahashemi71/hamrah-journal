import { ACTOR, IDENTITY, priceColumn, UNIT, type ColumnDoc } from './column.ts'

const R5_NOTE = 'R5: report it beside its money column; Σ of this and Σ of the money can differ in sign'
const STAMPS = 'tradeStamps (shared/trade-stamps/stamps.ts, GREEN-1) — as the card shows it'
const NO_STAMP = 'the trade is not stamped (its day could not be read), or'
const NOT_JUDGED = 'not judgeable: no plan, a plan not built by «ساخت #plan» (no level or ATR kept), no fill price, or a plan of another symbol'

/**
 * **His five context answers after the open** (SMB7-B, D-935) — `trade_context_answers` (0060), written once; «بله» is
 * the healthy side of every question (his R2). Empty: never asked — never read as NO, and never back-filled.
 */
const contextColumn = (name: string, question: string): ColumnDoc => ({
  name, unit: 'YES, NO, UNKNOWN or SKIPPED', origin: 'frozen',
  source: `trade_context_answers (0060): his answer to «${question}» after the trade opened, written once — UNKNOWN his «نمی‌دانم», SKIPPED his «رد کردن»`,
  nullMeans: 'never asked: a trade from before 0060, one he typed, or one closed before he answered — never read as NO',
})
const CONTEXT_COLUMNS: readonly ColumnDoc[] = [
  contextColumn('context_fresh_move', 'روز دومِ یک حرکت با محرک تازه است — نه روز هفتمِ یک رالی کش‌آمده؟'),
  contextColumn('context_volume', 'حجم معاملات در حال باز شدن است؟'),
  contextColumn('context_institutions', 'حضور پول نهادی در حال بیشتر شدن است؟'),
  contextColumn('context_catalyst', 'پرایس‌اکشن پشتوانهٔ یک محرک معنادار دارد؟'),
  contextColumn('context_strength', 'حرکت فعلی نشانهٔ قدرت دارد — نه خستگی؟'),
]

/** `v_trades_enriched` — one row per live #trade card, a pyramid leg being its own row. */
export const TRADE_COLUMNS: readonly ColumnDoc[] = [
  ...IDENTITY,
  { name: 'symbol', unit: UNIT.text, source: 'cards.symbol', origin: 'frozen', nullMeans: 'a hand-typed trade naming no symbol' },
  { name: 'direction', unit: 'LONG or SHORT', source: 'cards.direction', origin: 'frozen', nullMeans: 'not said' },
  { name: 'timeframe', unit: UNIT.text, source: 'cards.timeframe', origin: 'frozen', nullMeans: 'not said' },
  priceColumn('entry', 'entry_price_scaled'),
  priceColumn('stop', 'stop_price_scaled — the stop when set, the only stop R is measured against (D-375)'),
  priceColumn('target', 'target_price_scaled'),
  priceColumn('exit', 'avg_exit_price_scaled — the volume-weighted exit MetaTrader filled'),
  { name: 'lots', unit: UNIT.lots, source: 'cards.volume_lots_hundredths ÷ 100', origin: 'frozen', nullMeans: 'not set' },
  { name: 'state', unit: 'open or closed', source: 'tradeOutcome (shared/trade-outcome.ts): closed once any card settles it', origin: 'derived', nullMeans: 'never empty' },
  { name: 'risk_at_entry', unit: UNIT.money, source: 'initialRiskMinor (shared/trade-outcome.ts): the money between entry and the stop when set, at the volume', origin: 'derived', nullMeans: 'no stop, no volume, or no definition of the symbol — never 0', rule: 'R5' },
  { name: 'net', unit: UNIT.money, source: 'tradeOutcome: every settling card\'s net plus the trade\'s own commission and swap', origin: 'derived', nullMeans: 'the trade is still open', rule: 'R5' },
  { name: 'r', unit: UNIT.r, source: `tradeOutcome: net ÷ risk_at_entry, rounded half away from zero. ${R5_NOTE}`, origin: 'derived', nullMeans: 'open, or no risk_at_entry to divide by — never 0', rule: 'R5' },
  { name: 'mfe_money', unit: UNIT.money, source: 'riskForVolumeMinor (shared/risk.ts) of the move from entry to the best price reached, at the volume; negative when it never went his way', origin: 'derived', nullMeans: 'no excursion reading (EXIT-PRICE part 2), or no definition of the symbol', rule: 'R5' },
  { name: 'mfe_r', unit: UNIT.r, source: `tradeExcursion (shared/excursion.ts): that move ÷ the stop distance — price R, not money R. ${R5_NOTE}`, origin: 'derived', nullMeans: 'no excursion reading, or no stop — never 0', rule: 'R5' },
  { name: 'mae_money', unit: UNIT.money, source: 'riskForVolumeMinor of the move from entry to the worst price reached, at the volume; negative is against him', origin: 'derived', nullMeans: 'no excursion reading, or no definition of the symbol', rule: 'R5' },
  { name: 'mae_r', unit: UNIT.r, source: `tradeExcursion: that move ÷ the stop distance. ${R5_NOTE}`, origin: 'derived', nullMeans: 'no excursion reading, or no stop — never 0', rule: 'R5' },
  { name: 'capture_pct', unit: UNIT.pct, source: 'r ÷ mfe_r × 100, rounded half away from zero (BRK-3\'s capture): realised money R — costs included — over the best price R, so not a pure share of the price move', origin: 'derived', nullMeans: 'r or mfe_r is empty, or mfe_r ≤ 0 (no favourable move to divide by)' },
  { name: 'broker_day', unit: UNIT.day, source: 'brokerWall (shared/trade-stamps/broker-wall.ts): the broker\'s calendar day of the fill — a different wall from journal_day, never mixed with it', origin: 'derived', nullMeans: 'the broker\'s clock cannot be known for this trade' },
  { name: 'setup', unit: 'setup name and version; Main = the built-in play, his main path (never "no setup")', source: 'effectiveSetup (shared/setups): its own, else its pyramid\'s leg 1', origin: 'derived', nullMeans: 'no setup named' },
  { name: 'from_plan_card_id', unit: UNIT.id, source: 'cards.from_plan_card_id — the #plan it was recorded from (v_plans_enriched.card_id). A plan since deleted keeps its id here and has no row there', origin: 'frozen', nullMeans: 'not recorded from a plan' },
  { name: 'plan_age_min', unit: UNIT.minutes, source: `${STAMPS}: plan's instant to the fill, to the nearest minute`, origin: 'derived', nullMeans: `${NO_STAMP} it has no plan — never 0` },
  { name: 'entry_type', unit: 'SP2L_E1 … OTHER (GREEN-3)', source: 'its plan\'s cards.entry_type, read through from_plan_card_id', origin: 'frozen', nullMeans: 'no plan, or the plan names none' },
  { name: 'exit_reason', unit: 'STOP, TARGET or OTHER per closing card, space-separated; - for a close with none', source: 'MetaTrader\'s cards.exit_reason of each settling #result, oldest first — one token per close, so the n-th token is the n-th close', origin: 'frozen', nullMeans: 'open: no close yet' },
  { name: 'exit_why', unit: 'GREEN-3 reasons per closing card, space-separated; - for a close he gave none', source: 'his own cards.exit_why of each settling #result, oldest first — one token per close', origin: 'frozen', nullMeans: 'open: no close yet' },
  { name: 'mistake_tags', unit: 'tag keys, space-separated', source: 'cards.mistake_tags, in his order', origin: 'frozen', nullMeans: 'none tagged' },
  { name: 'since_last_loss_min', unit: UNIT.minutes, source: `${STAMPS}: from the latest loss of the broker day that closed before the fill`, origin: 'derived', nullMeans: `${NO_STAMP} no earlier loss that day` },
  { name: 'trade_no', unit: UNIT.count, source: `${STAMPS}: the position's number in the broker day (a pyramid is one position)`, origin: 'derived', nullMeans: `${NO_STAMP} the broker's clock cannot be known` },
  { name: 'streak_before', unit: 'W, L or B per earlier closed position, space-separated', source: `${STAMPS}: how the day's earlier positions ended`, origin: 'derived', nullMeans: 'none closed before it' },
  { name: 'session', unit: 'broker session id', source: `${STAMPS}: by the broker's wall clock`, origin: 'derived', nullMeans: `${NO_STAMP} the broker's clock cannot be known` },
  { name: 'minutes_to_ny_open', unit: UNIT.minutes, source: `${STAMPS}: signed, by the broker's wall clock`, origin: 'derived', nullMeans: `${NO_STAMP} the broker's clock cannot be known` },
  { name: 'entry_mood', unit: 'CALM … BORED', source: `${STAMPS}: the mood in force at the fill`, origin: 'derived', nullMeans: `${NO_STAMP} no mood set before it` },
  { name: 'entry_source', unit: 'PLAN_EXECUTOR or MANUAL', source: `${STAMPS} (EXEC-1)`, origin: 'derived', nullMeans: 'not known — never read as MANUAL' },
  { name: 'alive_tomorrow', unit: 'yes, at_risk, no or unknown', source: 'pyramid_legs.survive_state, frozen on the tick that first saw the position (SURVIVE-1)', origin: 'derived', nullMeans: 'not recorded: hand-typed, before 0046, or never seen by the guard — never read as yes' },
  { name: 'setup_outside', unit: UNIT.yn, source: `${STAMPS}: the setup is off the account's list as the list stands now (SURVIVE-1)`, origin: 'derived', nullMeans: 'the trade is not stamped' },
  { name: 'context_in_force', unit: 'UP, DOWN or RANGE', source: 'contextAt (shared/day-context/alignment.ts): his latest day-context call at or before the fill, on the journal day', origin: 'derived', nullMeans: 'no call made before the fill' },
  { name: 'pyramid_id', unit: 'DEAL:<ticket> of leg 1', source: 'cards.pyramid_id', origin: 'frozen', nullMeans: 'not a pyramid leg' },
  { name: 'leg_index', unit: UNIT.count, source: 'cards.leg_index, 1 for the first leg', origin: 'frozen', nullMeans: 'not a pyramid leg' },
  { name: 'grade', unit: 'A, B or C (D-837)', source: 'cards.grade — its plan’s, copied once when the two were linked (D-837)', origin: 'frozen', nullMeans: 'no graded plan' },
  { name: 'plan_invalidated_at', unit: UNIT.utc, source: 'invalidated_at of the plan it was recorded from (SIG-A engine, D-860) — before the exit: invalidated before exit; empty or after: held', origin: 'frozen', nullMeans: 'no plan, or its invalidation never fired' },
  ACTOR, // who played the row (SIM-4)
  // STATS-1A (D-894, D-895) — after `actor`, as every new column is (C6).
  { name: 'plan_adherence', unit: 'YES, PARTLY or NO', source: 'cards.plan_adherence — his «طبق پلن بودم؟» on the #trade', origin: 'frozen', nullMeans: 'not answered — never read as NO' },
  { name: 'gates_at_fill', unit: 'Q1, DAY_END, MISSED_URGE or FIRST_TOUCH, space-separated', source: 'gatesAt (shared/day-mood/gates-at.ts): the sizing panel’s rows that stood at the fill — the tab’s moods and «پایان روز» set by then, his urge marks, its live plan’s entry type — by his rules as they stand now', origin: 'derived', nullMeans: 'no row stood at the fill' },
  { name: 'closed_at', unit: UNIT.instant, source: 'tradeOutcome: the occurred_at of the latest card that settles it', origin: 'derived', nullMeans: 'open: no close yet' },
  { name: 'closed_day', unit: UNIT.day, source: 'tradeOutcome: the journal day that latest settling card is filed under', origin: 'derived', nullMeans: 'open: no close yet' },
  // STATS-1B (D-905, D-906) — after `closed_day` (C6). Read from the plan's own derivation, `cards.plan_sources` (PLAN-3).
  { name: 'entry_level_atr', unit: 'decimal string, multiples of ATR (2 places), floored', source: `entryDistanceOf (shared/plan-build/entry-far.ts): |this fill − the level its plan was built on| ÷ that plan's ATR — the plan builder's mean high − low of 14 closed M5 bars (D-836), not BRK-1's true range`, origin: 'derived', nullMeans: `${NOT_JUDGED} — never 0`, rule: 'R3' },
  { name: 'entry_far', unit: UNIT.yn, source: 'entryFarOf (shared/plan-build/entry-far.ts), the «ورود دور از سطح پلن» rule applied to this fill: Y when more than K × that ATR from the level, K = entry_far_atr_hundredths as Settings stand at this export — so an older trade is judged by today\'s K, as setup_outside is by today\'s list', origin: 'derived', nullMeans: NOT_JUDGED },
  { name: 'panel_lots', unit: UNIT.lots, source: 'its plan\'s plan_sources.lots_hundredths ÷ 100 — the sizing panel\'s lots at the plan\'s grade when «ساخت #plan» built it (D-838)', origin: 'derived', nullMeans: 'no plan, a plan not built by «ساخت #plan» or built for another symbol, or the panel did not size it' },
  // SMB7-B (D-935) — after `panel_lots`, as every new column is (C6). STATS-1's future buckets (its AMENDMENT F).
  ...CONTEXT_COLUMNS,
  // GREEN-4 (D-983) — after the context answers, as every new column is (C6).
  { name: 'order_type', unit: 'MARKET, STOP or LIMIT', source: 'cards.order_type — MetaTrader’s type of the order that opened the deal, from the sync’s read (BUY/SELL → MARKET, *_STOP → STOP, *_LIMIT → LIMIT)', origin: 'frozen', nullMeans: 'not read: typed by hand, an order the terminal did not return, or a stop-limit — never read as MARKET' },
  // PLAY-1A (D-991) — after `order_type`, as every new column is (C6). A play is a setup's name; its versions stay apart.
  { name: 'setup_name', unit: 'the setup\'s name — the play; Main = the built-in play, his main path (never "no setup")', source: 'the setup `setup` spells (its own, else its pyramid\'s leg 1), its name alone (setupParts)', origin: 'derived', nullMeans: 'no setup named' },
  { name: 'setup_version', unit: UNIT.text, source: 'the same setup\'s version label', origin: 'derived', nullMeans: 'no setup named, or «Main» (the built-in has no version)' },
  // PLAYS-1C (D-1001, D-1003) — after `setup_version`, as every new column is (C6). What each R stands on, why a trade has
  // none, and a risk he typed afterwards with the R it gives — KEPT APART: `r` and `risk_at_entry` never read it, and no
  // figure computed from `r` does. `risk_typed_at` is not exported (scope-warden's cut).
  { name: 'risk_typed', unit: UNIT.money, source: 'cards.risk_typed_minor — the risk he typed afterwards on «تکمیل داده‌ها» for a closed trade with no r, once, final after a 15-second undo (0071). Never read by risk_at_entry or r', origin: 'derived', nullMeans: 'not typed — never 0', rule: 'R5' },
  { name: 'r_basis', unit: 'STOP_AT_ENTRY, STOP_LATER, STOP_UNTIMED or TYPED_LATER', source: 'rBasisOf (shared/r-basis.ts): what the R stands on. With r: its stop when set, by the card\'s own seconds without a stop — on the opening order or at the fill\'s second (STOP_AT_ENTRY), set after it (STOP_LATER, D-371: still the R), or no moment to tell by: typed on the card, from before 0017, or stamped before its own fill (STOP_UNTIMED). With r empty and r_typed set: TYPED_LATER. A stop the sync records after he typed a risk wins', origin: 'derived', nullMeans: 'neither r nor r_typed' },
  { name: 'r_missing', unit: 'NO_STOP, STOP_LATER_UNSEEN or RISK_UNKNOWN', source: 'rMissingOf (shared/r-basis.ts): why risk_at_entry is empty or 0, so r is — no stop when set and none seen at startup or close (NO_STOP); a stop seen only at startup or at close, set some time after the fill (STOP_LATER_UNSEEN); a stop when set but no definition of the symbol, no volume or entry, or a risk that rounds to 0 (RISK_UNKNOWN)', origin: 'derived', nullMeans: 'risk_at_entry is above 0' },
  { name: 'r_typed', unit: UNIT.r, source: `net ÷ risk_typed, rounded half away from zero — r's own rounding (rHundredths). KEPT APART: never in r, never in any figure computed from r; where r is set, r is the trade's R (r_basis). ${R5_NOTE}`, origin: 'derived', nullMeans: 'open — or open again, its close in the bin, risk_typed still printed — or no risk typed; never 0', rule: 'R5' },
  // UX-10B item 7 (D-1018) — after `r_typed`, as every new column is (C6). What the broker charged: parts of `net`, beside it.
  { name: 'swap', unit: UNIT.money, source: 'recordedCosts (shared/trade-costs.ts): cards.swap_minor of the trade and of its live settling #result cards. The recorded ones only — a card with none recorded adds nothing, so a synced trade settled by a typed #result shows the entry’s alone. A part of net, already inside it: never add it to net', origin: 'derived', nullMeans: 'no card of the trade recorded a swap — never 0' },
  { name: 'commission', unit: UNIT.money, source: 'recordedCosts (shared/trade-costs.ts): cards.commission_minor of the trade and of its live settling #result cards. The recorded ones only — a card with none recorded adds nothing, so a synced trade settled by a typed #result shows the entry’s alone. A part of net, already inside it: never add it to net', origin: 'derived', nullMeans: 'no card of the trade recorded a commission — never 0' },
  // UX-10B item 8 (D-1019) — where the call in force at the fill came from.
  { name: 'context_source_in_force', unit: 'OWNER, PROPOSAL or RECHECK', source: 'day_contexts.source (0075) of the call context_in_force reads: OWNER his press or the routine, PROPOSAL his acceptance of the 09:30 proposal, RECHECK his adoption of a re-check', origin: 'derived', nullMeans: 'no call stood before the fill, or the call in force was made before 0075, when a source was not recorded' },
  // HOUG-1 (D-1024) — after `context_source_in_force` (C6). The dialog after a result: «طبق پلن؟» is `plan_adherence`.
  { name: 'entry_trigger', unit: 'BOREDOM, RECOVER_LOSS, MISSED_MOVE, FEAR_GIVING_BACK, LONG_WAIT or CLEAR_SETUP', source: 'entry_triggers (0076): his answer to «چه چیزی مرا وارد کرد؟» in the dialog after the position closed, written once per trade — since UX-12 item 8 (D-1094) on every leg of the trades answered together, before it on the first leg only (on a later leg only when its leg 1 was in the bin at the answer); a count of rows counts a pyramid once per leg — asked of a trade of «Main», one never tagged, one with no plan, or one whose plan was under 15 minutes old at the fill', origin: 'frozen', nullMeans: 'not asked, not answered, a trade from before 0076, or a later leg of a pyramid answered before UX-12 item 8 (that answer is on leg 1)' },
  { name: 'mood_after', unit: 'CALM … BORED', source: 'moodAfter (shared/after-result/closing.ts): his first mood on the closing result’s tab at or after it — «حالت الان؟» after the position closed, this press or the header’s — on the position’s first leg', origin: 'derived', nullMeans: 'open, no mood set since the close, a trade MetaTrader does not hold (no synced close), or a later leg of a pyramid' },
  // HOUG-1 item 8 (D-1027) — after `mood_after` (C6). His own tags, so «آمار» can break «Main» down by them.
  { name: 'tags', unit: 'his own tag names, one per line (a quoted cell); in his order', source: 'card_tags and tags (0036): the tags he put on the trade card itself, archived ones too, as the card shows them — a name holds no line break, so the line is the one separator a name cannot contain. A first tag starting with =, + or @ is written after an apostrophe, as every cell is (the formula guard)', origin: 'frozen', nullMeans: 'no tag on the card' },
  // SETUP-BULK-1 (D-1187) — after `tags` (C6). A play named after the close is no evidence for that play.
  { name: 'setup_named_after_close', unit: UNIT.yn, source: 'namedAfterClose (shared/plays/named-at.ts), from card_revisions: Y when the play `setup` spells is neither the play the trade had at its FIRST exit nor the play its plan (the one linked now) had then — a change by hand, in bulk or a trade typed after its close alike. A later leg with no play of its own takes its leg 1\'s answer whole; another version of the same play counts as another play. Histories older than 0037 (2026-10-18) begin at the card\'s creation with the play it held that day, so an earlier change reads N', origin: 'derived', nullMeans: 'no play named' },
  // PLAN-PARTS-2 (D-1243) — after `setup_named_after_close` (C6). Two rows of one plan with parts 1 and 2 are one trade of his (his ruling of 2026-12-26).
  { name: 'order_part', unit: '1 or 2', source: 'executor_orders.part (0096) of the order whose fill opened the position: which half of a two-target plan this trade is', origin: 'frozen', nullMeans: 'a one-target plan\'s, not sent by the executor, or its fill was not read. As it was sent: it stays when he removes the plan\'s second target afterwards' },
]
