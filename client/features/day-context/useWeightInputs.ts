import type { GuardStatus } from '../../../shared/live-guard/status.ts'
import type { GuardSettings } from '../../../shared/schemas/guard-settings.ts'
import { localDay } from '../../../shared/time.ts'
import { useResource } from '../../app/useResource.ts'
import { readAlerts, readGuardSettings } from '../live-guard/api.ts'
import { readNewsDays } from '../news-day/api.ts'
import { laterToday } from '../news-day/newsDay.ts'
import { useDayContext } from './useDayContext.ts'
import { weightInputsOf, type WeightInputs } from './weightInputs.ts'

/**
 * **The weight's inputs, read** — every one a journal read; nothing here reaches MetaTrader (CTX-1). `guard` is the
 * status the caller already holds (the day view's alert strip polls it); `'read'` reads it once, for the calculator,
 * which has none. With no account there is no day and no context: `none`, and the size is not weighted.
 */
export function useWeightInputs(accountId: string | undefined, guard: GuardStatus | null | 'read'): WeightInputs {
  const settings = useResource<GuardSettings | null>((signal) => (accountId === undefined ? Promise.resolve(null) : readGuardSettings(accountId, signal)), [accountId ?? null])
  const calls = useDayContext(accountId, null)
  const own = guard === 'read' && accountId !== undefined
  const status = useResource(async (signal) => (own ? (await readAlerts(accountId, localDay(), signal)).guard : null), [accountId ?? null, own ? 'read' : 'given'])
  // Today's releases (WRAP-2 item 2d): read once with the rest; a failed read says nothing more, as an unknown calendar.
  const today = localDay()
  const news = useResource((signal) => (accountId === undefined ? Promise.resolve(null) : readNewsDays(accountId, today, today, signal)), [accountId ?? null, today])
  if (accountId === undefined) return { state: 'none' }
  return weightInputsOf(accountId, settings, calls, guard === 'read' ? status.data : guard, laterToday(news.data?.[today], today, Date.now()))
}
