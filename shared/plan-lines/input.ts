import { z } from 'zod'

import type { Card } from '../schemas/card.ts'
import { ChartLinesSchema, type ChartLines } from '../schemas/plan-chart-lines.ts'
import { approxFiguresOf } from './approx.ts'

/** «نمایش روی چارت» pressed on a #plan: the mark he wants now (PLAN-LINES-1, D-961). As ★'s input, a boolean. */
export const ShowOnChartInputSchema = z.strictObject({ show_on_chart: z.boolean() })

/** **His three switches in «پنل پلن‌ها»** (UX-11 item 3, D-1067): the whole set of lines he wants drawn now, strict. */
export const ChartLinesInputSchema = ChartLinesSchema

/** The plan's columns its lines are read from. */
export type PlanLinesOf = Pick<Card, 'entry_price_scaled' | 'stop_price_scaled' | 'target_price_scaled' | 'body'>

/**
 * **The lines a plan has to draw** — the rows `planRowsOf` writes: a typed price, or the ≈ entry and stop of a prep
 * plan's text (UX-8 A1b). Read without the instrument's scale: a ≈ figure finer than the chart's digits is the one line
 * said here that the file still leaves out (its row is refused there, D-977).
 */
export function linesOfPlan(card: PlanLinesOf): ChartLines {
  const approx = approxFiguresOf(card.body)
  return {
    entry: card.entry_price_scaled !== null || approx.entry !== null,
    stop: card.stop_price_scaled !== null || approx.stop !== null,
    target: card.target_price_scaled !== null,
  }
}

/** **What the switches draw of this plan**: a line switched on that the plan has. */
export function drawnLinesOf(card: PlanLinesOf, lines: ChartLines): ChartLines {
  const has = linesOfPlan(card)
  return { entry: lines.entry && has.entry, stop: lines.stop && has.stop, target: lines.target && has.target }
}

/**
 * **Switches that draw nothing of the plan** (D-1068; data-integrity-reviewer's finding 2) — then the plan is off the
 * chart and its lines go back to on. Judged against the lines the plan has, never the three booleans alone: an
 * entry-only plan with its entry switched off is off, or a target typed later would appear alone, unasked. The server
 * judges the card it writes, the panel the card it shows, by this one rule.
 */
export function drawsNothing(card: PlanLinesOf, lines: ChartLines): boolean {
  const drawn = drawnLinesOf(card, lines)
  return !drawn.entry && !drawn.stop && !drawn.target
}
