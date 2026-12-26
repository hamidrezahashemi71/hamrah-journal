import { BREAKOUT_BUCKETS } from '../../../shared/breakout/buckets.ts'
import { formatScaled } from '../../../shared/price.ts'
import { EXITS_BY_RULE } from '../../../shared/schemas/exit-why.ts'
import { BOOTSTRAP_RESAMPLES, BOOTSTRAP_SEED, EXPECTANCY_MIN_N, ROLLING_WINDOWS } from '../../../shared/schemas/stats-expectancy.ts'
import { STATS_MIN_N } from '../../../shared/schemas/stats-figures.ts'
import { TAIL_DIVISOR } from './bootstrap.ts'

/**
 * **How the statistics page's STATS-1B and STATS-1C figures are made — in words, from the constants that make them**
 * (amendment D: "formulas in DATA_DICTIONARY"; D-905 … D-907, D-986). `DATA_DICTIONARY.md` prints this list after the datasets
 * (`server/analytics/dictionary.ts`), so a reader of the export finds every block's rule beside the columns it reads.
 * Every number here is interpolated from the constant the code uses — `formulas.test.ts` holds each block, part and
 * bucket to a line, and each line's numbers to its constant — so the text cannot drift from the arithmetic.
 */
export interface Formula {
  readonly figure: string
  readonly formula: string
}

const hundredths = (value: number): string => formatScaled(value, 100)
const ofAtr = (bp: number): string => hundredths(Math.trunc(bp / 100))
const { compressionBp, touchesOrMore, roomEdgeHundredths, newsMinutes } = BREAKOUT_BUCKETS
const FOLLOW = `${hundredths(roomEdgeHundredths)}R`
const SMALL = `fewer than ${String(STATS_MIN_N)}: its n and «نمونه کم», no figure (the owner's ruling R2)`
const SHARE = 'a share in basis points of its own n'
// STATS-1C (D-986): the bootstrap's own numbers, and the expectancy's mark — a figure that stays, unlike R2's.
const TAIL = BOOTSTRAP_RESAMPLES / TAIL_DIVISOR
const INTERVAL = `its 95 % bootstrap interval: ${String(BOOTSTRAP_RESAMPLES)} resamples, with replacement, of the r of the trades that have one, in close order (closed_at, then card_id), drawn by mulberry32 from the fixed seed ${String(BOOTSTRAP_SEED)} — the same datasets give the same interval; the percentile method: each resample's Σ r sorted, the sums at ${String(TAIL)} and ${String(BOOTSTRAP_RESAMPLES - 1 - TAIL)} (counting from 0) ÷ their n, half away from zero; none under two`
const MARKED = `fewer than ${String(EXPECTANCY_MIN_N)}: the figure stays, with its interval, marked «نمونه کم است» (the owner's ruling Q2, 2026-11-13) — the R by its own n`
const UNKNOWN_R = 'a trade with r empty is counted as «R نامعلوم» — in n and the money, never in the R, never as 0'

export const STATS_FORMULAS: readonly Formula[] = [
  { figure: 'process (Jeff’s 2×2)', formula: `every closed trade of the range (v_trades_enriched, state closed) in exactly one of four cells. RIGHT = plan_adherence YES and gates_at_fill empty and setup_outside N and entry_far N — each known to hold; an unanswered question, an unread lock or a fill that cannot be judged is BROKEN. WON = net > 0, else LOST. A cell: n, Σ and per-trade net · R; ${SMALL}` },
  { figure: 'process: a pyramid add', formula: 'a leg with leg_index > 1 takes its leg 1’s entry_far and entry_level_atr (the owner’s ruling D3: an add is placed off the level by design); a leg 1 not in the datasets leaves the add unjudged' },
  { figure: 'skill score', formula: `per calendar month of journal_day: the mean of the tile’s parts that each have n ≥ ${String(STATS_MIN_N)}, as 0–100, half away from zero (ruling D1); no such part: n and «نمونه کم». «کمترین» marks the month’s lowest of two or more scored tiles, equal-lowest all` },
  { figure: 'IDEA', formula: 'n = the month’s plans (v_plans_enriched) whose v_breakouts.brk_outcome is FOLLOWED, FAILED or STOPPED — taken or not (ruling Q1)' },
  { figure: 'follow_through', formula: `IDEA: FOLLOWED ÷ triggered, ${SHARE}` },
  { figure: 'grade_edge', formula: `IDEA: 50 + (A’s follow-through % − C’s) ÷ 2, by v_plans_enriched.grade (ruling D2); only with ≥ ${String(STATS_MIN_N)} triggered plans of A and of C` },
  { figure: 'EXECUTION', formula: 'n = the month’s trades, open or closed. Legs with their precondition met are NOT measured: no stored fact says it per leg (LEG2 events are per plan and in no view; R10 keeps only breaches seen live)' },
  { figure: 'adherence', formula: `EXECUTION: plan_adherence YES ÷ answered (YES, PARTLY, NO — ruling D5), ${SHARE}` },
  { figure: 'near_level', formula: `EXECUTION: entry_far N ÷ judged (entry_far not empty; D3 for adds), ${SHARE}. The month’s median entry_level_atr of the judged is reported beside it` },
  { figure: 'exits_by_rule', formula: `EXECUTION: closes whose one reason (exit_why, else exit_reason) is ${EXITS_BY_RULE.join(', ')} ÷ closes with a reason, ${SHARE}` },
  { figure: 'PERFORMANCE', formula: 'n = the month’s trades, open or closed; each part is the clean share, so higher is better' },
  { figure: 'no_panel_row', formula: `PERFORMANCE: trades with gates_at_fill empty ÷ trades, ${SHARE}` },
  { figure: 'within_panel', formula: `PERFORMANCE: lots ≤ panel_lots ÷ trades with both (ruling D4: under the panel is not a deviation), ${SHARE}` },
  { figure: 'mood_not_end', formula: `PERFORMANCE: entry_mood not one of v_days.end_moods ÷ trades with an entry_mood, ${SHARE}; a trade with entry_mood empty is left out, never counted clean (the owner’s ruling Q6), so its n falls and D1’s n ≥ ${String(STATS_MIN_N)} applies to what is left` },
  { figure: 'outside_gap', formula: `PERFORMANCE: since_last_loss_min empty or ≥ v_days.reentry_gap_min ÷ trades, ${SHARE}; not measured when R5 is off. since_last_loss_min is the same broker day’s latest losing close only` },
  { figure: 'breakouts (BRK-3 A)', formula: `the range’s plans BRK-2 has stamped, taken or not; per bucket of each BRK-1 figure the triggered ones (FOLLOWED, FAILED, STOPPED), FOLLOWED ÷ triggered, and the closed trades recorded from them (from_plan_card_id): n, Σ and per-trade net · R. A bucket with no triggered plan is not listed; an empty figure is «نامعلوم», its own bucket; ${SMALL}` },
  { figure: 'compression', formula: `brk_compression_bp < ${ofAtr(compressionBp.tightBelow)} · ${ofAtr(compressionBp.tightBelow)}–${ofAtr(compressionBp.looseAbove)} · > ${ofAtr(compressionBp.looseAbove)} of ATR` },
  { figure: 'touches', formula: `brk_touch_count 0 · 1 · 2 · ${String(touchesOrMore)}+ (0: the level was not visited in BRK-1’s window — a known value)` },
  { figure: 'approach', formula: 'brk_approach as BRK-1 wrote it: SPIKE · CHANNEL · NONE' },
  { figure: 'session', formula: 'brk_session as BRK-1 wrote it, by the broker’s clock' },
  { figure: 'room', formula: `brk_room_r < ${FOLLOW} · ≥ ${FOLLOW} — BRK-2’s follow-through mark` },
  { figure: 'news', formula: `|brk_news_minutes| < ${String(newsMinutes)} · ≥ ${String(newsMinutes)} minutes — SIG-A’s news block` },
  { figure: 'capture (BRK-3 B)', formula: `the range’s closed trades with mfe_money: the median of capture_pct (empty when mfe_r ≤ 0 — never a division by zero), Σ mfe_money · Σ mfe_r available, Σ net · Σ r realised, available − realised given back (its R over the trades with both). ${SMALL}` },
  { figure: 'versus («مکانیکی در برابر من»)', formula: `simulator only, his SIM account beside its mechanical twin (sim_players): the range’s journal days on which the twin has a v_plans_enriched row (ruling Q3); each side’s closed trades filed on those days, n, Σ and per-trade net · R; the two sides read apart, never merged; ${SMALL}` },
  { figure: 'speed', formula: `the median of analysis_to_plan_s, and of plan_to_send_s, over the range’s plans that have each (an even count: the mean of the middle two); a negative span — an analysis link re-pointed to one written after the plan — is left out; ${SMALL}` },
  // STATS-1C group A (D-986)
  { figure: 'expectancy (STATS-1C)', formula: `the range’s closed trades: Σ net ÷ n, and beside it Σ r ÷ the trades with an r, half away from zero; ${UNKNOWN_R}. Beside the R mean, ${INTERVAL}. ${MARKED}` },
  { figure: 'average win · average loss', formula: 'wins are net > 0, losses net < 0, a net of exactly 0 in neither (counted); each side its n, Σ and per-trade net · r, every trade at its own r. The ratio: average win ÷ |average loss| from the sums, Σ win × n of the losses ÷ (|Σ loss| × n of the wins), in money and beside it in r over the trades with one; none with no win or no loss' },
  { figure: 'a risk typed afterwards (PLAYS-1C)', formula: `kept apart from every figure on this page: the range’s closed trades with r empty and r_typed set — a risk he typed afterwards, in money (risk_typed) — and only them. The expectancy’s own figure over them, r_typed in r’s place: Σ net ÷ n, and beside it Σ r_typed ÷ n, half away from zero, with the same 95 % bootstrap interval over their r_typed in close order (the expectancy’s function unchanged, D-986). ${MARKED}. A trade whose r is set — a stop recorded after the risk was typed — is in the expectancy above, never here` },
  { figure: 'rolling expectancy', formula: `for the k-th closed trade in close order, from k = ${String(ROLLING_WINDOWS.w20)} (and k = ${String(ROLLING_WINDOWS.w50)}): the mean net of the ${String(ROLLING_WINDOWS.w20)} (${String(ROLLING_WINDOWS.w50)}) trades ending at it, and beside it the mean r of those of them that have one; no point before the window is full` },
  { figure: 'per play', formula: `a play is a setup's NAME, stable across its versions (PLAY-1A, D-991): v_trades_enriched.setup_name; Main, the built-in play (HOUG-1, D-1026), and empty, never tagged, are rows of their own, never dropped, so the rows’ n and the next table’s add up to the closed trades. Only the trades whose play was named at trade time (setup_named_after_close not Y). Under each named play, one row per setup_version, their n adding up to it; none under the two without a play. Each: n, wins (net > 0) ÷ n, its expectancy and interval as above, Σ net · Σ r; by net, the most first, ties by the spelling, never tagged last. ${MARKED}` },
  // SETUP-BULK-1 (D-1188)
  { figure: 'per play, named after the close', formula: `the range’s closed trades with setup_named_after_close Y, kept apart from the table above and never summed with it: by setup_name alone, no row per version; each the same figures and the same order. In the cells they are one value of the play dimension, AFTER_CLOSE, never their play’s; the break of Main by tags leaves them out; and no day holding one is an adherent day of the 30-day challenge. ${MARKED}` },
  // PLAY-1A (D-994)
  { figure: 'missed plans per play (hypothetical)', formula: `the range’s plans with missed_at, by v_plans_enriched.setup_name as above (a row per setup_version under a named play): n; each hypo_outcome counted — target, stop, neither, ambiguous, and unread while none is in; the win rate target ÷ (target + stop), ${SHARE}, none with neither; and the mean of hypo_r over the plans that have one (TARGET: + |target − entry| ÷ |entry − stop| of the plan’s own prices; STOP: −1.00; NEITHER, AMBIGUOUS and unread empty, never 0; a plan with two targets — part1_lots set — left out whole, its −1.00 too: its second target was never read), ÷ that n half away from zero, with ${INTERVAL.replace('of the r of the trades that have one, in close order (closed_at, then card_id)', 'of those hypo_r, in the order of the dataset')}. HYPOTHETICAL: no money, never summed with — and never in a row of — any figure of the trades; most missed first, ties by the spelling, never tagged last. ${MARKED}` },
  // STATS-1C group B (D-987)
  { figure: 'win rate', formula: 'the range’s closed trades with net > 0 ÷ all of them, a share in basis points of its own n — whatever part of the split each is in (the owner’s Q4)' },
  { figure: 'outcome split', formula: 'every closed trade of the range in exactly one part, the first that holds: outside plan (setup_outside Y) → exit before target (his mistake tag EXITED_EARLY) → breakeven (every close’s one reason — exit_why, else exit_reason — is BE_STOP, or the net is exactly 0) → win (net > 0) → loss. Each part’s n and its share of the whole. A part never changes a trade’s money or r: a breakeven keeps its real r in every expectancy (his Q4)' },
  { figure: 'drawdown against the caps', formula: 'per range day of v_days, from the curve’s own readings: daily = R30’s base (balance_start, when r30_basis is balance_sod or nothing he journalled was open across the day’s start) − the day’s lowest equity; total = R31’s base, the initial_balance, − the day’s lowest equity, when r31_mode is static. When r31_mode is trailing the total is NOT measured: MetaTrader trails the peak deal by deal, these files keep it by day, and a high reached and given back inside a day — or a part-close, whose moment they do not hold — would leave every later figure too low; nor does the curve draw a trailing R31 floor (D-990). Each never below 0, over its cap (r30_limit_bp / r31_limit_bp of the base, as Settings stand), the share in basis points floored, so 10000 is the cap reached. A day with no lowest equity, or a base that is no positive amount, is not measured and is counted. The figure is the range’s worst measured day, ≤ when its low is the worst case of overlapping positions; off when the rule is off' },
  { figure: 'daily P&L', formula: 'per range day, v_days.net — the day’s own closed trades — with r_sum and r_n beside it, none on a day nothing closed; and the running Σ from the range’s first day, the r over the days with one. It is the trades’ P&L: pnl_day, which the curve’s balance follows, also holds a #result settling no #trade' },
  { figure: 'trade table', formula: 'the range’s closed trades, newest first: journal_day and the fill’s time, setup, net · r, plan_adherence as answered (empty: not answered, never NO), and the R:R its own entry, stop and target planned — |target − entry| ÷ |entry − stop| in hundredths (plannedRrHundredths, the card’s R:R line), the three read digit by digit at the instrument’s scale; none when one is empty or unreadable, the three are not at one scale, or the stop distance is 0' },
]
