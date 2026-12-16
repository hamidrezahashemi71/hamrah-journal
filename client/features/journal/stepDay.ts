import { parseRoute } from '../../app/routes.ts'
import { navigate } from '../../app/useRoute.ts'
import { monthOf, shiftDay } from './month.ts'

/**
 * One day back or forward — the keys' and the swipe's one way, the navigation a tab's click makes. **From the day in the
 * address now**, not the render's: `navigate` writes it at once, and a second press that comes before the page has
 * re-rendered would otherwise step from the old day again and skip one (found by `day-nav.spec.ts`). Lifted out of
 * `MonthPage.tsx` unchanged when `N` learnt to bring a hidden day back (COL-HIDE-1, D-1206).
 */
export function stepDay(accountId: string, rendered: string, step: 1 | -1): void {
  const now = parseRoute(window.location.hash)
  const from = now.name === 'month' && now.accountId === accountId && now.day !== null ? now.day : rendered
  const next = shiftDay(from, step)
  navigate({ name: 'month', accountId, month: monthOf(next), day: next })
}
