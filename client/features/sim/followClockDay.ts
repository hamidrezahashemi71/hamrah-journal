import { useEffect, useRef } from 'react'

import type { SimClock } from '../../../shared/sim/clock.ts'
import { localDay } from '../../../shared/time.ts'
import { PLAYED_SEGMENT } from '../../app/routes.ts'
import { navigateReplacing, useRoute } from '../../app/useRoute.ts'
import { monthOf } from '../journal/month.ts'

/**
 * **The simulator's day page follows its clock** (SIM-2 item 00, owner's first run F3, D-742). His first run: «روز بعد»
 * moved the clock to 22 Oct, the page followed by hand, then a restart put the replay back on 21 Oct 01:00 — and the
 * page stayed on its hash, 22 Oct, a day the played market had not reached.
 *
 * Today is the page's own `localDay()`, which in SIM is the played instant's (the page's clock, D-735). Two rules:
 * - a page on a day **after** today goes to today — the played future does not exist yet;
 * - when today changes (the next day, a restart, playing past midnight), a page on the old today goes with it.
 * A page on an earlier day he chose is left where it is. Nothing else: no setting, no switch.
 */
export function dayToFollow(routeDay: string | null, lastToday: string | null, today: string): string | null {
  if (routeDay === null) return null
  if (routeDay > today) return today
  if (lastToday !== null && lastToday !== today && routeDay === lastToday) return today
  return null
}

/**
 * On the simulator's page only (`TransportBar`): re-checked on every clock it reads and every move of the route. And the
 * veil's two moves (SIM-3d, D-759): an address that still names a date once the day is hidden is written again as the
 * token, and the token, once the dates are shown again, as the day it stood for.
 */
export function useFollowClockDay(clock: SimClock): void {
  const route = useRoute()
  const lastToday = useRef<string | null>(null)
  const hidden = clock.anchor.hide_dates
  useEffect(() => {
    const today = localDay()
    const before = lastToday.current
    lastToday.current = today
    if (route.name === 'played') {
      if (!hidden) navigateReplacing({ name: 'month', accountId: route.accountId, month: monthOf(today), day: today })
      return
    }
    if (route.name !== 'month') return
    const day = dayToFollow(route.day, before, today)
    if (day !== null) navigateReplacing({ ...route, month: monthOf(day), day })
    else if (hidden && !window.location.hash.endsWith(`/${PLAYED_SEGMENT}`)) navigateReplacing(route)
  }, [clock, route, hidden])
}
