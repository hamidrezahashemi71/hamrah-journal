import { createContext, use } from 'react'

import type { ColumnsPlan, DayColumn } from './columns.ts'

/**
 * **The day page's columns, as his presses left them** (COL-HIDE-1, D-1206) — handed down from the app's one column
 * (`useDayColumnsState`) to every reader of "is this column drawn" and to the three controls.
 */
export interface DayColumns {
  readonly plan: ColumnsPlan
  /** Hide a shown column — its control's press; the focus goes to the strip it leaves. */
  readonly hide: (column: DayColumn) => void
  /** Show a hidden column — its strip's press; the focus goes back to its control. */
  readonly show: (column: DayColumn) => void
  /** `N` with the day hidden: the day comes back, then `then` runs, once it is drawn. */
  readonly revealDay: (then: () => void) => void
}

/** Anywhere but the day page: nothing of his choice applies and nothing is offered — today's page. */
export const NO_DAY_COLUMNS: DayColumns = {
  plan: {
    applied: false, offered: false, allows: { clock: true, day: true, side: true }, strips: [], around: null,
    canHide: { clock: false, day: false, side: false },
  },
  hide: () => undefined,
  show: () => undefined,
  revealDay: (then) => { then() },
}

export const DayColumnsContext = createContext<DayColumns>(NO_DAY_COLUMNS)

export const useDayColumns = (): DayColumns => use(DayColumnsContext)
