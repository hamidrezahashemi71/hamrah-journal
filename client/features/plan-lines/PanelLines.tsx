import { useState } from 'react'

import { linesOfPlan } from '../../../shared/plan-lines/input.ts'
import { CHART_LINES, type ChartLine, type OpenPlan } from '../../../shared/schemas/plan-chart-lines.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { setChartLines } from './api.ts'
import { pressedLines, shownLinesOf } from './lines.ts'
import { PLAN_LINES_WORDS } from './locale/index.ts'
import styles from './PanelLines.module.css'

/**
 * **A plan's lines on the chart, switched one by one in «پنل پلن‌ها»** (UX-11 item 3, D-1067; his answer of 2026-11-22: a
 * row under the figures) — placed by core through the module's slot (`panelLines`, `client/app/chartLinesSlot.ts`).
 *
 * - **One row under the plan's two lines** (shown while the panel's chart icon is pressed — PANEL-2, D-1132), four even
 *   columns in MetaTrader's order left to right whatever the language: «چارت», then a switch for the entry, the stop and
 *   the target — each pressed while its line is on the chart
 *   (`aria-pressed`, a fill as well as the ink), named in words. A line the plan has no price for is «—», no switch.
 * - **A press is the whole set** (`pressedLines`): that one line on or off among the lines drawn; nothing left drawn is
 *   the plan off the chart — the server's rule, the card's icon then reads off. The panel's first write: PIN-1's "no
 *   write" amended to "the chart lines only" (D-1067, amends D-1005) — never a send, an edit or money.
 * - **No state of its own** but the write in flight: the page's re-read (the write bus) presses the switches; all three
 *   are disabled while a write is out. **A failure is said in its own line** (`role="alert"`) — the panel's channel, as
 *   a refused copy is: the toast host is the journal, hidden behind MetaTrader (D-1006).
 */
export function PanelLines({ plan }: { readonly plan: OpenPlan }) {
  const words = useWords(PLAN_LINES_WORDS)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const has = linesOfPlan(plan)
  const shown = shownLinesOf(plan, plan.chart_lines)

  async function press(line: ChartLine): Promise<void> {
    setBusy(true)
    setFailed(false)
    try {
      await setChartLines(plan.id, pressedLines(plan, plan.chart_lines, line))
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className={styles.lines} dir="ltr" role="group" aria-label={words.panel.group} data-pin-lines={plan.id}>
        <span className={styles.caption} dir="auto">{words.panel.chart}</span>
        {CHART_LINES.map((line) => (has[line] ? (
          <button
            key={line}
            type="button"
            className={styles.line}
            aria-pressed={shown[line]}
            aria-label={words.panel.lineOn[line]}
            disabled={busy}
            data-pin-line={line}
            onClick={() => { void press(line) }}
          >
            <span dir="auto">{words.line[line]}</span>
          </button>
        ) : (
          <span key={line} className={styles.none} data-pin-line={line} data-empty>—</span>
        )))}
      </div>
      {failed && <p className={styles.failed} role="alert">{words.error}</p>}
    </>
  )
}
