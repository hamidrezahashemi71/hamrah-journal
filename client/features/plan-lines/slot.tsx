import { ALL_LINES, type OpenPlan } from '../../../shared/schemas/plan-chart-lines.ts'
import type { ChartLinesSlot } from '../../app/chartLinesSlot.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { ChartLinesToggle } from './ChartLinesToggle.tsx'
import { IndicatorTab } from './indicator/IndicatorTab.tsx'
import { LevelsTab } from './levels/LevelsTab.tsx'
import { PLAN_LINES_WORDS } from './locale/index.ts'
import { PanelLines } from './PanelLines.tsx'

/**
 * **The module's two slots, filled from the page's open-plans read** (UX-11 item 3, D-1067) — the answer that says which
 * plans are open and which of their lines the chart draws, so the card's icon and the panel's switches never read them
 * apart from it (D-1005's reason). `MonthPage` builds it from `useMonthData`'s `openPlans` and the account, and provides
 * it; core places each part where its slot is (`client/app/chartLinesSlot.ts`) — the panel's tabs too (CHART-1, D-1133).
 */
export function chartLinesSlot(openPlans: readonly OpenPlan[] | null, accountId: string): ChartLinesSlot {
  const byId = new Map((openPlans ?? []).map((plan) => [plan.id, plan]))
  return {
    // «پنل پلن‌ها»'s tabs (CHART-1, D-1133): «پلن‌ها» the panel's own plans, under the name this module's words give it.
    panelTabs: {
      plans: <TabName of="plans" />,
      others: [
        // Keyed by the account: the panel stays open across a switch, and nothing typed for one account may reach another.
        { key: 'levels', label: <TabName of="levels" />, panel: <LevelsTab key={accountId} accountId={accountId} /> },
        { key: 'indicator', label: <TabName of="indicator" />, panel: <IndicatorTab key={accountId} accountId={accountId} /> },
      ],
    },
    cardMark: (card, open) => <ChartLinesToggle card={card} open={open} lines={byId.get(card.id)?.chart_lines ?? ALL_LINES} />,
    panelLines: (planId) => {
      const plan = byId.get(planId)
      return plan === undefined ? null : <PanelLines plan={plan} />
    },
  }
}

/** A tab's name in the language in force (§157 row 1) — a component, so the slot itself needs no words. */
function TabName({ of }: { readonly of: 'plans' | 'levels' | 'indicator' }) {
  return useWords(PLAN_LINES_WORDS).tabs[of]
}
