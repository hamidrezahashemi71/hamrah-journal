import { useId, useRef, useState, type ReactNode } from 'react'

import type { PanelTabs } from '../../app/chartLinesSlot.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { tabIdsOf, Tabs, type TabItem } from '../../design/index.ts'
import { PIN_WORDS } from './locale/index.ts'
import { PanelHead, type PanelLinesShown } from './PanelHead.tsx'
import { fitWindow, tabSizeOf } from './pip.ts'
import styles from './PlanPanel.module.css'

/** «پلن‌ها»'s key — the core's own tab; the others are the module's. */
export const PLANS_TAB = 'plans'

/**
 * **«پنل پلن‌ها» with tabs** (CHART-1, the plan's §2.4; D-1133) — the head, the tablist (`Tabs`, the shelf's), and the tab
 * shown: «پلن‌ها» is the plans exactly as PANEL-2 draws them, «سطوح» and «اندیکاتور» the `chart-lines` module's, through
 * its slot. The head's chart icon belongs to the plans: it shows only on their tab.
 *
 * **A tab's press asks the window for that tab's size** (`tabSizeOf`; scope-warden: the press is the one trigger) — the
 * plans their own compact height, the others room for a box and a list. Refused, the window stays and the tab scrolls.
 * The panel opens on «پلن‌ها», always.
 */
export function TabbedPanel({ account, tabs, plans, plansCount, lines }: {
  readonly account: string
  readonly tabs: PanelTabs
  readonly plans: ReactNode
  readonly plansCount: number
  readonly lines: PanelLinesShown
}) {
  const words = useWords(PIN_WORDS)
  const idBase = useId()
  const [current, setCurrent] = useState(PLANS_TAB)
  const panel = useRef<HTMLDivElement>(null)
  const items: TabItem[] = [{ key: PLANS_TAB, label: tabs.plans }, ...tabs.others.map(({ key, label }) => ({ key, label }))]
  const shown = tabs.others.find((tab) => tab.key === current)
  const ids = tabIdsOf(idBase, current)

  function select(key: string): void {
    if (key === current) return
    setCurrent(key)
    // The panel window's own view — the journal's is another window.
    const view = panel.current?.ownerDocument.defaultView
    if (view !== null && view !== undefined) fitWindow(view, tabSizeOf(key, plansCount))
  }

  return (
    <>
      <PanelHead account={account} lines={current === PLANS_TAB ? lines : null} />
      <Tabs label={words.button} tabs={items} current={current} onSelect={select} idBase={idBase} />
      <div ref={panel} role="tabpanel" id={ids.panel} aria-labelledby={ids.tab} className={styles.tabPanel} data-pin-tab={current}>
        {shown === undefined ? plans : shown.panel}
      </div>
    </>
  )
}
