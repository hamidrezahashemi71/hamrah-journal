import { useState } from 'react'

import type { Card } from '../../../shared/schemas/card.ts'
import { CHART_LINES, type ChartLines } from '../../../shared/schemas/plan-chart-lines.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { IconButton, useToast } from '../../design/index.ts'
import { setShowOnChart } from './api.ts'
import { chartStateOf, shownLinesOf } from './lines.ts'
import { PLAN_LINES_WORDS } from './locale/index.ts'

/**
 * **«نمایش روی چارت»** (PLAN-LINES-1, D-961) — an icon beside an open #plan's ★ since UX-10A item 9 (D-1015; the «…»
 * held it before): one press saves at once, and it is not a card edit (★'s rule). «Hamrah Prep» then draws the plan's
 * lines on the chart. Placed by core through the module's slot (`cardMark`, `client/app/chartLinesSlot.ts`, D-1067).
 *
 * - **Three states** (UX-11 item 3, D-1067): on — `aria-pressed` true; **partly** — `"mixed"`, while a line the plan has
 *   is switched off in «پنل پلن‌ها», the tooltip naming the lines drawn; off — false. The icon stays **the plan's one
 *   switch**: partly → off keeps his set of lines, and on again draws that set (as an ended order and its re-send do).
 * - **Drawn on an open plan only** — `open` is CardList's `recordsAs`, from the same open-plans read the server's file
 *   is written from; a withdrawn, missed or filled plan has nothing to draw, so it shows no icon. `lines` is that read's.
 * - **Written, then the day's re-read presses it** — no state of its own (scope-warden: the chart follows within seconds
 *   anyway); the icon is disabled while the write is out, and a write that fails says so in a toast.
 */
export function ChartLinesToggle({ card, open, lines }: { card: Card; open: boolean; lines: ChartLines }) {
  const words = useWords(PLAN_LINES_WORDS)
  const say = useToast()
  const [busy, setBusy] = useState(false)
  if (!open) return null

  async function toggle(on: boolean): Promise<void> {
    setBusy(true)
    try {
      await setShowOnChart(card.id, on)
    } catch {
      say({ key: `chart-lines-${card.id}`, tone: 'error', text: words.error })
    } finally {
      setBusy(false)
    }
  }

  const state = chartStateOf(card, lines)
  const shown = shownLinesOf(card, lines)
  // Partly with none of its lines drawn — an edit took away the one price left switched on — says so in words (the
  // data-integrity review's note 2); one press in the panel puts it right.
  const drawn = CHART_LINES.filter((line) => shown[line]).map((line) => words.line[line])
  const hint = state === 'on' ? words.on : state === 'off' ? words.off : drawn.length === 0 ? words.nothingDrawn : words.partly(drawn.join(' · '))
  return (
    <IconButton
      icon="chart"
      size="mark" // the ★'s own box: a plan's header no taller than any other card's (UX rule 9)
      label={words.show}
      hint={hint}
      aria-pressed={state === 'partly' ? 'mixed' : state === 'on'}
      disabled={busy}
      data-chart-lines={state}
      onClick={() => { void toggle(state === 'off') }}
    />
  )
}
