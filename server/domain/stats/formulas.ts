import { BREAKOUT_BUCKETS } from '../../../shared/breakout/buckets.ts'
import { formatScaled } from '../../../shared/price.ts'
import { EXITS_BY_RULE } from '../../../shared/schemas/exit-why.ts'
import { STATS_MIN_N } from '../../../shared/schemas/stats-figures.ts'

/**
 * **How the statistics page's STATS-1B figures are made — in words, from the constants that make them** (amendment D:
 * "formulas in DATA_DICTIONARY"; D-905 … D-907). `DATA_DICTIONARY.md` prints this list after the datasets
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
]
