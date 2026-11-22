import type { ChartLines, ChartLinesState } from '../../../shared/schemas/plan-chart-lines.ts'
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

/**
 * «پنل پلن‌ها»'s three switches (UX-11 item 3, D-1067): the lines he wants drawn, the whole set — then the day re-read, so
 * the panel and the card's icon draw what the server now holds (its answer is that state, D-1068).
 */
export async function setChartLines(cardId: string, lines: ChartLines): Promise<ChartLinesState> {
  const state = await unwrap<ChartLinesState>(await api.api.cards[':id']['chart-lines'].$put({ param: { id: cardId }, json: lines }))
  announceDayChanged()
  return state
}
