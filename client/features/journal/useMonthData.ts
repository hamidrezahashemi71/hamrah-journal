import { dayLimitCheck } from '../../../shared/day-limit.ts'
import { localDay } from '../../../shared/time.ts'
import { useResource, type ResourceOptions } from '../../app/useResource.ts'
import type { Exposure } from '../cards/kinds/types.ts'
import { readInstruments } from '../cards/risk/api.ts'
import { readOpenPlans } from '../open-plans/api.ts'
import { readPlanProposals } from '../plan-link/api.ts'
import { readClockNotice } from '../clock-notice/index.ts'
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
const ON_DAY_CHANGE: ResourceOptions = { refetch: 'on-day-change' }

export function useMonthData(accountId: string, month: string, day: string | null) {
  const account = useResource((signal) => readAccount(accountId, signal), [accountId], ON_DAY_CHANGE)
  const view = useResource((signal) => readMonth(accountId, month, signal), [accountId, month], ON_DAY_CHANGE)
  const dayView = useResource(
    (signal) =>
      day === null ? Promise.resolve(null) : readDay(accountId, day, signal),
    [accountId, day],
    ON_DAY_CHANGE,
  )
  /** Account-wide, so it does not change with the month or the day — only with a write. */
  const openPlans = useResource((signal) => readOpenPlans(accountId, signal), [accountId], ON_DAY_CHANGE)
  /** The either/or groups of the account (PLAN-1) — derived by the server, like the open plans, and re-read with them. */
  const scenarios = useResource((signal) => readScenarios(accountId, signal), [accountId], ON_DAY_CHANGE)
  /** The recorded trades one open plan of his fits (5L-B-fix) — derived by the server, re-read with the open plans. */
  const planProposals = useResource((signal) => readPlanProposals(accountId, signal), [accountId], ON_DAY_CHANGE)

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
  const instruments = useResource((signal) => readInstruments(accountId, signal), [accountId], ON_DAY_CHANGE)

  /**
   * **Does the balance equal MetaTrader's** (day 23B-2) — read on load and re-read after every write (the bus), never on a
   * timer. Account-wide, like the open plans: the month on screen does not change it.
   */
  const reconciliation = useResource((signal) => readReconciliation(accountId, signal), [accountId], ON_DAY_CHANGE)
  /**
   * A change of the broker's clock he has not dismissed (23B-4), and the broker's clock now (CLOCK-1, D-1166): a journal
   * read, re-read beside the badge.
   */
  const clockNotice = useResource((signal) => readClockNotice(accountId, signal), [accountId], ON_DAY_CHANGE)

  /**
   * **Every read above follows the write bus** (UX-7 item 4, D-845): any write that changes what the day view reads —
   * a card, an instrument, the sync, a setting, the context, the mood, or the guard writing a card by itself — is
   * announced (`dayChanged.ts`), and each of these reads again. **All of them**, always, as 23B-2 asked of a card write:
   * a new card changes the day's list and its tab's count, a Result the balance, a recorded trade the open plans, and the
   * balance is what the reconciliation badge re-checks. Still no cache and no key (D-036).
   */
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

  return { account, view, dayView, openPlans, scenarios, planProposals, instruments, reconciliation, clockNotice, dayLimit, exposure }
}
