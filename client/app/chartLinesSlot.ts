import { createContext, use, type ReactNode } from 'react'

import type { Card } from '../../shared/schemas/card.ts'

/**
 * **The `chart-lines` module's two named slots** (UX-11 item 3, D-1067; the modules spec's §4 "named slots" and §3 rule 5:
 * core never imports a module) — where core places what the module draws, without naming it:
 *
 * - `cardMark` — beside an open plan's ★ (`CardList`): the plan's switch, on · partly · off;
 * - `panelLines` — under a plan's figures in «پنل پلن‌ها» (`PlanPanel`): which of its lines the chart draws.
 *
 * **Filled by the page that holds both** — `MonthPage`, the one core file that imports the module (through its door,
 * `client/features/plan-lines/index.ts`), from its own open-plans read — never a registry filled by an import. **Absent,
 * nothing is drawn** (rule 2, "off means absent"): a page that provides no value shows no chart control. The panel is a
 * portal of the page, so it reads the page's value.
 */
export interface ChartLinesSlot {
  readonly cardMark: (card: Card, open: boolean) => ReactNode
  readonly panelLines: (planId: string) => ReactNode
  /**
   * The panel's tabs beside «پلن‌ها» (CHART-1, D-1133): «سطوح» and «اندیکاتور». Absent, the panel has no tabs — PANEL-2's
   * panel exactly; present, `PlanPanel` draws the tablist, «پلن‌ها» its own plans under the name the module gives it.
   */
  readonly panelTabs?: PanelTabs
}

/** One tab the module adds to «پنل پلن‌ها»: its key, its name, its content. */
export interface PanelTab {
  readonly key: string
  readonly label: ReactNode
  readonly panel: ReactNode
}

/** The plans tab's name — the module's words name all three (§157 row 1) — and the module's own tabs, in their order. */
export interface PanelTabs {
  readonly plans: ReactNode
  readonly others: readonly PanelTab[]
}

export const ChartLinesSlotContext = createContext<ChartLinesSlot | null>(null)

export const useChartLinesSlot = (): ChartLinesSlot | null => use(ChartLinesSlotContext)
