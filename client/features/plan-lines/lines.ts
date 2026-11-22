import { drawnLinesOf, linesOfPlan, type PlanLinesOf } from '../../../shared/plan-lines/input.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { CHART_LINES, type ChartLine, type ChartLines } from '../../../shared/schemas/plan-chart-lines.ts'

/**
 * **What the chart draws of a plan, and what a press asks for** (UX-11 item 3, D-1067, D-1068) — pure, so the icon's
 * three states and the panel's switches are tested as data. Both read the one rule the server judges a write by
 * (`drawnLinesOf`, `shared/plan-lines/input.ts`): a line drawn is one switched on that the plan has — a typed price, or
 * the ≈ of a prep plan.
 */
export type PlanChart = PlanLinesOf & Pick<Card, 'show_on_chart'>
export type ChartState = 'on' | 'partly' | 'off'

const NONE: ChartLines = { entry: false, stop: false, target: false }

/** The lines drawn now: none while the plan is off the chart. */
export function shownLinesOf(card: PlanChart, lines: ChartLines): ChartLines {
  return card.show_on_chart === 1 ? drawnLinesOf(card, lines) : NONE
}

/** **The card's icon**: off with the plan's switch off; partly while a line the plan has is switched off; else on. */
export function chartStateOf(card: PlanChart, lines: ChartLines): ChartState {
  if (card.show_on_chart !== 1) return 'off'
  const has = linesOfPlan(card)
  return CHART_LINES.some((line) => has[line] && !lines[line]) ? 'partly' : 'on'
}

/**
 * **The set a press on one switch asks for** — the switches show what the chart draws, so a press turns that one line
 * on or off among the lines drawn now (a plan off the chart starts from none). A line the plan has no price for keeps
 * what he last set for it, so a target typed later follows his choice. If nothing is left drawn the server takes the
 * plan off the chart (`drawsNothing`).
 */
export function pressedLines(card: PlanChart, lines: ChartLines, pressed: ChartLine): ChartLines {
  const has = linesOfPlan(card)
  const shown = shownLinesOf(card, lines)
  const next = (line: ChartLine): boolean => {
    if (!has[line]) return lines[line]
    return line === pressed ? !shown[line] : shown[line]
  }
  return { entry: next('entry'), stop: next('stop'), target: next('target') }
}
