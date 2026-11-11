import { api } from '../../app/rpc.ts'
import { unwrap } from '../../app/useResource.ts'
import { announceDayChanged } from '../../app/dayChanged.ts'

/**
 * «نمایش روی چارت» (PLAN-LINES-1, D-961): his mark on a #plan, then the day re-read (the write bus, D-845) — the tick
 * shows what the server now holds. The chart follows on the journal's next tick and the indicator's.
 */
export async function setShowOnChart(cardId: string, on: boolean): Promise<void> {
  await unwrap<{ show_on_chart: 0 | 1 }>(await api.api.cards[':id']['show-on-chart'].$put({ param: { id: cardId }, json: { show_on_chart: on } }))
  announceDayChanged()
}
