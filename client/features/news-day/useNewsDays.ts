import type { NewsDay } from '../../../shared/news/news-days.ts'
import { useResource } from '../../app/useResource.ts'
import { daysOfMonth } from '../journal/month.ts'
import { readNewsDays } from './api.ts'

/** No news read — not yet, or it failed: every day unmarked, as an unknown calendar is (WRAP-2: unknown → no badge). */
const NONE: Readonly<Record<string, NewsDay>> = {}

/**
 * The month's news days. A failed read marks nothing and says nothing: the marks are a reading aid, never a gate. Read
 * again on every write the bus announces (UX-7 item 4): the broker's clock measured is what places today's releases.
 */
export function useNewsDays(accountId: string, month: string): Readonly<Record<string, NewsDay>> {
  const days = daysOfMonth(month)
  const read = useResource((signal) => readNewsDays(accountId, days[0] ?? `${month}-01`, days.at(-1) ?? `${month}-01`, signal), [accountId, month], { refetch: 'on-day-change' })
  return read.data ?? NONE
}
