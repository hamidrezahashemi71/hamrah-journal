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
}

export const ChartLinesSlotContext = createContext<ChartLinesSlot | null>(null)

export const useChartLinesSlot = (): ChartLinesSlot | null => use(ChartLinesSlotContext)
