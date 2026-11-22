import { ALL_LINES, type OpenPlan } from '../../../shared/schemas/plan-chart-lines.ts'
import type { ChartLinesSlot } from '../../app/chartLinesSlot.ts'
import { ChartLinesToggle } from './ChartLinesToggle.tsx'
import { PanelLines } from './PanelLines.tsx'

/**
 * **The module's two slots, filled from the page's open-plans read** (UX-11 item 3, D-1067) — the answer that says which
 * plans are open and which of their lines the chart draws, so the card's icon and the panel's switches never read them
 * apart from it (D-1005's reason). `MonthPage` builds it from `useMonthData`'s `openPlans` and provides it; core places
 * each part where its slot is (`client/app/chartLinesSlot.ts`).
 */
export function chartLinesSlot(openPlans: readonly OpenPlan[] | null): ChartLinesSlot {
  const byId = new Map((openPlans ?? []).map((plan) => [plan.id, plan]))
  return {
    cardMark: (card, open) => <ChartLinesToggle card={card} open={open} lines={byId.get(card.id)?.chart_lines ?? ALL_LINES} />,
    panelLines: (planId) => {
      const plan = byId.get(planId)
      return plan === undefined ? null : <PanelLines plan={plan} />
    },
  }
}
