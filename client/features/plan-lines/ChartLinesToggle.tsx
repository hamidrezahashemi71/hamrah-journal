import { useState } from 'react'

import type { Card } from '../../../shared/schemas/card.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { IconButton, useToast } from '../../design/index.ts'
import { setShowOnChart } from './api.ts'
import { PLAN_LINES_WORDS } from './locale/index.ts'

/**
 * **«نمایش روی چارت»** (PLAN-LINES-1, D-961) — an icon beside an open #plan's ★ since UX-10A item 9 (D-1015; the «…»
 * held it before): one press saves at once, and it is not a card edit (★'s rule). «Hamrah Prep» then draws the plan's
 * entry, stop and target on the chart. `aria-pressed` says whether it is on; the tooltip says so in words.
 *
 * - **Drawn on an open plan only** — `open` is CardList's `recordsAs`, from the same open-plans read the server's file
 *   is written from; a withdrawn, missed or filled plan has nothing to draw, so it shows no icon.
 * - **Written, then the day's re-read presses it** — no state of its own (scope-warden: the chart follows within seconds
 *   anyway); the icon is disabled while the write is out, and a write that fails says so in a toast.
 */
export function ChartLinesToggle({ card, open }: { card: Card; open: boolean }) {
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

  const shown = card.show_on_chart === 1
  return (
    <IconButton
      icon="chart"
      size="mark" // the ★'s own box: a plan's header no taller than any other card's (UX rule 9)
      label={words.show}
      hint={shown ? words.on : words.off}
      aria-pressed={shown}
      disabled={busy}
      data-chart-lines={shown ? 'on' : 'off'}
      onClick={() => { void toggle(!shown) }}
    />
  )
}
