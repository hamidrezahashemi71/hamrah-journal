import { useState } from 'react'

import type { Card } from '../../../shared/schemas/card.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { HeaderMenuCheck, HeaderMenuSeparator, useToast } from '../../design/index.ts'
import { setShowOnChart } from './api.ts'
import { PLAN_LINES_WORDS } from './locale/index.ts'

/**
 * **«نمایش روی چارت»** (PLAN-LINES-1, D-961) — in an open #plan's «…»: a tick that saves at once and leaves the menu
 * open, and not a card edit (★'s rule). «Hamrah Prep» then draws the plan's entry, stop and target on the chart.
 *
 * - **Offered on an open plan only** — `open` is CardList's `recordsAs`, from the same open-plans read the server's file
 *   is written from; a withdrawn, missed or filled plan has nothing to draw, so it offers no tick.
 * - **Written, then the day's re-read ticks it** — no state of its own (scope-warden: the chart follows within seconds
 *   anyway); the tick is disabled while the write is out, and a write that fails says so in a toast.
 */
export function ChartLinesMenuItem({ card, open }: { card: Card; open: boolean }) {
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
    <>
      <HeaderMenuSeparator />
      <HeaderMenuCheck checked={shown} disabled={busy} onChange={(on) => { void toggle(on) }} data-chart-lines={shown ? 'on' : 'off'}>
        {words.show}
      </HeaderMenuCheck>
    </>
  )
}
