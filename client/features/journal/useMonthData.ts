import { dayLimitCheck } from '../../../shared/day-limit.ts'
import { localDay } from '../../../shared/time.ts'
import { useResource } from '../../app/useResource.ts'
import type { Exposure } from '../cards/kinds/types.ts'
import { readInstruments } from '../cards/risk/api.ts'
import { readOpenPlans } from '../open-plans/api.ts'
import { readPlanProposals } from '../plan-link/api.ts'
import { readClockChanges } from '../clock-notice/api.ts'
import { readReconciliation } from '../reconcile/api.ts'
import { readScenarios } from '../scenarios/api.ts'
import { readAccount, readDay, readMonth } from './api.ts'

/**
 * Everything the month page reads, and the one rule about when it is stale.
 *
 * Moved out of `MonthPage` on 11c″, with its notes, when the open-plans strip and the calculator would
 * have taken that file past the ~250-line rule. A hook rather than a provider: one page reads it, and
 * a context would be the state manager SPEC.md §2 rules out, arriving by another name.
 */
export function useMonthData(accountId: string, month: string, day: string | null) {
  const account = useResource((signal) => readAccount(accountId, signal), [accountId])
  const view = useResource((signal) => readMonth(accountId, month, signal), [accountId, month])
  const dayView = useResource(
    (signal) =>
      day === null ? Promise.resolve(null) : readDay(accountId, day, signal),
    [accountId, day],
  )
  /** Account-wide, so it does not change with the month or the day — only with a write. */
  const openPlans = useResource((signal) => readOpenPlans(accountId, signal), [accountId])
  /** The either/or groups of the account (PLAN-1) — derived by the server, like the open plans, and re-read with them. */
  const scenarios = useResource((signal) => readScenarios(accountId, signal), [accountId])
  /** The recorded trades one open plan of his fits (5L-B-fix) — derived by the server, re-read with the open plans. */
  const planProposals = useResource((signal) => readPlanProposals(accountId, signal), [accountId])

  /**
   * This account's instruments (0027: a definition is one account's), read once for the page and handed to every card
   * form and view.
   *
   * It belongs here rather than inside the forms for the reason the day's images do: a day renders
   * several cards, and fetching the same three-field table per card would be an N+1 the app has no
   * cache to absorb (D-036). It is also genuinely page-level data — the list changes only when a symbol
   * is defined for the account, which the day sync can do, so it is re-read with every other write below.
   *
   * A failure is not fatal. The risk fields say they cannot price a position and the rest of every
   * card still writes and saves — an instruments table that did not load must not cost him the
   * entry he was making (UX rule 4).
   */
  const instruments = useResource((signal) => readInstruments(accountId, signal), [accountId])

  /**
   * **Does the balance equal MetaTrader's** (day 23B-2) — read on load and re-read after every write below, never on a
   * timer. Account-wide, like the open plans: the month on screen does not change it.
   */
  const reconciliation = useResource((signal) => readReconciliation(accountId, signal), [accountId])
  /** A change of the broker's clock he has not dismissed (23B-4): a journal read, re-read beside the badge. */
  const clockChanges = useResource((signal) => readClockChanges(accountId, signal), [accountId])

  /**
   * Re-read after a write. **All of them**, always: a new card changes the day's list and the count on
   * its tab, a Result also moves the balance in the header, a recorded trade takes its plan out of
   * the open list, and the balance moving is exactly what the reconciliation badge re-checks (23B-2).
   *
   * This is what `useResource` having no cache costs and buys (D-036): the caller says when data
   * is stale, because it is the only thing that knows. The alternative is cache keys and
   * invalidation, which is where a hand-rolled data layer becomes the state manager SPEC.md §2
   * rules out.
   */
  function reloadAfterWrite(): void {
    dayView.reload()
    view.reload()
    openPlans.reload()
    scenarios.reload()
    planProposals.reload()
    reconciliation.reload()
    clockChanges.reload()
    instruments.reload()
  }

  /**
   * **The selected day's loss against the daily limit** (14, D-205) — derived during render from two reads the page
   * already makes, and `null` when there is nothing to say. Read only once the day on screen is the day asked for.
   */
  const shownDay = dayView.data?.day === day ? dayView.data : null
  const dayLimit =
    shownDay === null || account.data === null
      ? null
      : dayLimitCheck(shownDay.day_net_minor, shownDay.balance_at_day_start_minor, account.data.daily_loss_max_bp)

  /** What a plan written now has on top of it: the open plans, and — only when the day is today — the day's loss. */
  const exposure: Exposure = { openPlans: openPlans.data, todayLimit: day === localDay() ? dayLimit : null }

  return { account, view, dayView, openPlans, scenarios, planProposals, instruments, reconciliation, clockChanges, dayLimit, exposure, reloadAfterWrite }
}
