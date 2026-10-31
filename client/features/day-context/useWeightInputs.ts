import type { GuardStatus } from '../../../shared/live-guard/status.ts'
import type { GuardSettings } from '../../../shared/schemas/guard-settings.ts'
import { localDay } from '../../../shared/time.ts'
import { useResource, type ResourceOptions } from '../../app/useResource.ts'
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
/** Every read here follows the write bus (UX-7 item 4, D-845): a saved weight or threshold is sized by at once. */
const ON_DAY_CHANGE: ResourceOptions = { refetch: 'on-day-change' }

export function useWeightInputs(accountId: string | undefined, guard: GuardStatus | null | 'read'): WeightInputs {
  const settings = useResource<GuardSettings | null>((signal) => (accountId === undefined ? Promise.resolve(null) : readGuardSettings(accountId, signal)), [accountId ?? null], ON_DAY_CHANGE)
  const calls = useDayContext(accountId, null)
  const own = guard === 'read' && accountId !== undefined
  const status = useResource(async (signal) => (own ? (await readAlerts(accountId, localDay(), signal)).guard : null), [accountId ?? null, own ? 'read' : 'given'], ON_DAY_CHANGE)
  // Today's releases (WRAP-2 item 2d): read once with the rest; a failed read says nothing more, as an unknown calendar.
  const today = localDay()
  const news = useResource((signal) => (accountId === undefined ? Promise.resolve(null) : readNewsDays(accountId, today, today, signal)), [accountId ?? null, today], ON_DAY_CHANGE)
  if (accountId === undefined) return { state: 'none' }
  return weightInputsOf(accountId, settings, calls, guard === 'read' ? status.data : guard, laterToday(news.data?.[today], today, Date.now()))
}
