import { EXITS_BY_RULE } from '../../../shared/schemas/exit-why.ts'
import { SKILLS, type Skill, type SkillComponent, type SkillComponentFigure, type SkillMonth, type SkillTile } from '../../../shared/schemas/stats-blocks.ts'
import { STATS_MIN_N } from '../../../shared/schemas/stats-figures.ts'
import { medianOf, scaledRatio, shareBp } from './arithmetic.ts'
import { wasTriggered, type BreakoutRow } from './breakout-rows.ts'
import { closeReasons } from './execution.ts'
import type { EntryVerdict } from './process.ts'
import type { PlanRow, TradeRow } from './rows.ts'

/** His rules as they stand (`v_days`): the moods that close his day, and R5's gap after a loss (null: R5 off). */
export interface SkillRules {
  readonly end_moods: readonly string[]
  readonly reentry_gap_min: number | null
}

export interface SkillInput {
  /** The range's plans, and each one's BRK-1/BRK-2 row by card id. */
  readonly plans: readonly PlanRow[]
  readonly breakouts: ReadonlyMap<string, BreakoutRow>
  /** The range's trades, open or closed. */
  readonly trades: readonly TradeRow[]
  readonly rules: SkillRules
  readonly entryOf: (trade: TradeRow) => EntryVerdict
}

const HALF_BP = 5_000
const PERCENT = 100

const part = (id: SkillComponent, good: number, n: number): SkillComponentFigure => ({ id, value_bp: n === 0 ? null : shareBp(good, n), n })
const count = <T>(items: readonly T[], test: (item: T) => boolean): number => items.filter(test).length

/**
 * **IDEA** — was the idea right, taken or not (the owner's ruling Q1: BRK-2's verdict on every plan). I1 the share of
 * triggered plans that FOLLOWED; I2 the grade's edge, `50 + (A % − C %) ÷ 2` (ruling D2), only with ≥ 5 of each.
 */
function idea(plans: readonly PlanRow[], breakouts: ReadonlyMap<string, BreakoutRow>): { n: number; parts: SkillComponentFigure[] } {
  const triggered = plans.flatMap((plan) => {
    const row = breakouts.get(plan.card_id)
    return row !== undefined && wasTriggered(row) ? [{ grade: plan.grade, followed: row.outcome === 'FOLLOWED' }] : []
  })
  const ofGrade = (grade: string) => triggered.filter((one) => one.grade === grade)
  const [a, c] = [ofGrade('A'), ofGrade('C')]
  const rate = (group: readonly { followed: boolean }[]): number | null => (group.length < STATS_MIN_N ? null : shareBp(count(group, (one) => one.followed), group.length))
  const [rateA, rateC] = [rate(a), rate(c)]
  const edge: SkillComponentFigure = {
    id: 'grade_edge', value_bp: rateA === null || rateC === null ? null : HALF_BP + scaledRatio(rateA - rateC, 1, 2), n: a.length + c.length,
  }
  return { n: triggered.length, parts: [part('follow_through', count(triggered, (one) => one.followed), triggered.length), edge] }
}

/** **EXECUTION** — E1 «بله» of the answered (D5), E2 fills within K × ATR of the plan's level (D3 for adds), E3 closes by rule. */
function execution(trades: readonly TradeRow[], entryOf: SkillInput['entryOf']): SkillComponentFigure[] {
  const answered = trades.filter((trade) => trade.plan_adherence !== null)
  const judged = trades.map(entryOf).filter((entry) => entry.far !== null)
  const reasons = trades.filter((trade) => trade.closed).flatMap(closeReasons).filter((reason) => reason !== null)
  return [
    part('adherence', count(answered, (trade) => trade.plan_adherence === 'YES'), answered.length),
    part('near_level', count(judged, (entry) => entry.far === false), judged.length),
    part('exits_by_rule', count(reasons, (reason) => EXITS_BY_RULE.includes(reason)), reasons.length),
  ]
}

/**
 * **PERFORMANCE** — the clean share of each: no panel row at the fill, size within the panel (D4), a mood not of his end
 * moods — of the trades with a mood set, never counting an unknown as clean (ruling Q6) — outside R5's gap.
 */
function performance(trades: readonly TradeRow[], rules: SkillRules): SkillComponentFigure[] {
  const sized = trades.flatMap((trade) => (trade.lots_hundredths === null || trade.panel_lots_hundredths === null ? [] : [{ lots: trade.lots_hundredths, panel: trade.panel_lots_hundredths }]))
  const moods = trades.flatMap((trade) => (trade.entry_mood === null ? [] : [trade.entry_mood]))
  const gap = rules.reentry_gap_min
  return [
    part('no_panel_row', count(trades, (trade) => trade.gates.length === 0), trades.length),
    part('within_panel', count(sized, (one) => one.lots <= one.panel), sized.length),
    part('mood_not_end', count(moods, (mood) => !rules.end_moods.includes(mood)), moods.length),
    gap === null
      ? { id: 'outside_gap', value_bp: null, n: 0 }
      : part('outside_gap', count(trades, (trade) => trade.since_last_loss_min === null || trade.since_last_loss_min >= gap), trades.length),
  ]
}

/** A tile's score: the mean of its parts that have n ≥ 5 (the owner's ruling D1), 0–100, half away from zero; null with none. */
export function scoreOf(parts: readonly SkillComponentFigure[]): number | null {
  const counted = parts.flatMap((one) => (one.n >= STATS_MIN_N && one.value_bp !== null ? [one.value_bp] : []))
  return counted.length === 0 ? null : scaledRatio(counted.reduce((total, bp) => total + bp, 0), 1, counted.length * PERCENT)
}

function tilesOf(figures: Record<Skill, { n: number; parts: SkillComponentFigure[] }>): SkillTile[] {
  const tiles = SKILLS.map((skill) => ({ skill, n: figures[skill].n, score: scoreOf(figures[skill].parts), components: figures[skill].parts }))
  const scored = tiles.flatMap((tile) => (tile.score === null ? [] : [tile.score]))
  const least = scored.length >= 2 ? Math.min(...scored) : null
  return tiles.map((tile) => ({ ...tile, lowest: least !== null && tile.score === least }))
}

/**
 * **The three skill scores, monthly** (amendment D; D-906) — by the calendar month of the journal day a card is filed
 * under, newest first; a month holding neither a plan nor a trade of the range is not shown. Each part a share of its
 * own n; «legs with precondition met» is not a part: no stored fact says it (the DATA_DICTIONARY says so).
 */
export function skillsOf({ plans, breakouts, trades, rules, entryOf }: SkillInput): SkillMonth[] {
  const monthOf = (day: string): string => day.slice(0, 7)
  const months = [...new Set([...plans.map((plan) => monthOf(plan.journal_day)), ...trades.map((trade) => monthOf(trade.journal_day))])].sort().reverse()
  return months.map((month) => {
    const ofMonth = trades.filter((trade) => monthOf(trade.journal_day) === month)
    const distances = ofMonth.map(entryOf).flatMap((entry) => (entry.distance === null ? [] : [entry.distance]))
    return {
      month,
      tiles: tilesOf({
        IDEA: idea(plans.filter((plan) => monthOf(plan.journal_day) === month), breakouts),
        EXECUTION: { n: ofMonth.length, parts: execution(ofMonth, entryOf) },
        PERFORMANCE: { n: ofMonth.length, parts: performance(ofMonth, rules) },
      }),
      entry_distance: { median_atr_hundredths: medianOf(distances), n: distances.length },
    }
  })
}
