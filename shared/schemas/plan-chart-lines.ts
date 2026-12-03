import { z } from 'zod'

import type { Card } from './card.ts'
import { IdSchema, UtcInstantSchema } from './primitives.ts'
import { FlagSchema } from './setup.ts'

/**
 * **Which of a #plan's lines the chart draws** (UX-11 item 3, migration 0081, D-1067, D-1068) — its entry, its stop and
 * its target, each switched on its own from «پنل پلن‌ها». `cards.show_on_chart` (0065) stays the plan's one switch; these
 * say which of its lines that switch draws. Core, as every schema is (the modules spec's §3 rule 4): the `chart-lines`
 * module reads and writes it, the backup carries it.
 */

/** The three lines as the API says them — true: drawn while the plan is on the chart. */
export const ChartLinesSchema = z.strictObject({ entry: z.boolean(), stop: z.boolean(), target: z.boolean() })
export type ChartLines = z.infer<typeof ChartLinesSchema>
export type ChartLine = keyof ChartLines

/** The three, in MetaTrader's order of a ticket's prices (entry, SL, TP) — the panel's and the file's (E, S, T). */
export const CHART_LINES: readonly ChartLine[] = ['entry', 'stop', 'target']

/** A plan with no row: every line drawn — the defaults. */
export const ALL_LINES: ChartLines = { entry: true, stop: true, target: true }

/**
 * The row as the table holds it (0081; 0089 widened it, D-1127). Each rule here the table holds too (D-087). Since 0089 the
 * plan's two level lines — its order's price condition (C) and its invalidation (I), PLAN-CANCEL-1B's items 1–4 — are two
 * more flags, off by default: a backup from before 0089 holds neither and reads both off, as they were. They are never
 * gated on the three price lines (D-1068): a plan off the chart keeps them.
 */
export const PlanChartLinesRowSchema = z
  .strictObject({
    card_id: IdSchema,
    show_entry: FlagSchema,
    show_stop: FlagSchema,
    show_target: FlagSchema,
    set_at: UtcInstantSchema,
    show_cancel: FlagSchema.default(0),
    show_invalidation: FlagSchema.default(0),
  })
  // `chart_lines_one_price_line_on`: no line drawn is the plan off the chart, never a row.
  .refine((row) => row.show_entry + row.show_stop + row.show_target >= 1, {
    message: 'a plan on the chart draws at least one of its lines — none is the plan off the chart', path: ['show_entry'],
  })
export type PlanChartLinesRow = z.infer<typeof PlanChartLinesRowSchema>

/**
 * **Every line at its default** — such a row is never kept (the writer deletes it; a restore refuses one), so one state
 * has one shape and two journals in the same state write the same bytes: the three price lines on, C and I off (0089).
 */
export const isAllDefault = (row: Pick<PlanChartLinesRow, 'show_entry' | 'show_stop' | 'show_target' | 'show_cancel' | 'show_invalidation'>): boolean =>
  row.show_entry === 1 && row.show_stop === 1 && row.show_target === 1 && row.show_cancel === 0 && row.show_invalidation === 0

/** A plan's lines from its row, or the defaults when it has none. */
export const linesOfRow = (row: Pick<PlanChartLinesRow, 'show_entry' | 'show_stop' | 'show_target'> | undefined): ChartLines =>
  row === undefined ? ALL_LINES : { entry: row.show_entry === 1, stop: row.show_stop === 1, target: row.show_target === 1 }

/** **An open #plan as the open-plans read answers it** (D-1067): the card, and which of its lines the chart draws. */
export type OpenPlan = Card & { readonly chart_lines: ChartLines }

/** What a press on the three switches leaves stored: the plan's switch and its lines, as the PUT answers them. */
export interface ChartLinesState {
  readonly show_on_chart: 0 | 1
  readonly chart_lines: ChartLines
}
