import { createContext, useContext, type ReactNode } from 'react'

import type { GuardStatus } from '../../../shared/live-guard/status.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import type { Resource } from '../../app/useResource.ts'
import { useWeightInputs } from '../day-context/useWeightInputs.ts'
import { useConditionSound } from '../plan-conditions/sound.ts'
import type { WeightInputs } from '../day-context/weightInputs.ts'
import { MtReadScope } from '../mt-read/index.ts'
import type { AlertsAnswer } from './api.ts'
import { useGuardChanges } from './recorded.ts'
import { useAlerts } from './useAlerts.ts'

/**
 * **The day view's one read of the guard, shared** (FIELD-1B, D-580). The alert strip polled it alone until an open
 * #trade card's «افزودن بعدی» needed the same sizing status (D-418): two readers of one status must not be two
 * pollers, so the read is held here — once per day panel — and both take it from this context.
 *
 * `live` is today's view: a past day's alerts are a record, read once, and carry no status about now.
 *
 * It holds the day's memory of the guard's last read too (`MtReadScope`, GUARD-BOX-1 C5, D-1143): today's status only, so
 * «آخرین خواندن از متاتریدر» and its one timer exist on today alone.
 */
export interface DayGuard {
  readonly alerts: Resource<AlertsAnswer | null>
  readonly weights: WeightInputs
  readonly live: boolean
  /** The read in hand answers this panel's account and day — false while the tab before's answer stands (D-1161). */
  readonly ownRead: boolean
}

/** Exported for the static-markup tests that draw a host with a read in hand (D-034); the app provides it by `DayGuardScope`. */
export const DayGuardContext = createContext<DayGuard | null>(null)

export function DayGuardScope({ accountId, day, today, instruments, children }: {
  accountId: string
  day: string | null
  today: string
  /** The account's instruments: a stop or target move is an event only with its price scale (the feed's rule). */
  instruments: readonly Instrument[]
  children: ReactNode
}) {
  const live = day !== null && day === today
  const { alerts, own } = useAlerts(accountId, day, live)
  // What the server changed by itself — a card the guard wrote, the clock measured, the calendar fresh — re-reads the
  // day view through the bus (5L-B, UX-7 item 4, D-845); today's view alone, whose status is about now.
  useGuardChanges(live ? (alerts.data?.guard ?? null) : null, accountId)
  // A plan's rule that fired while today is open: one short tone, if he turned it on (SIG-A engine, D-860) — never a dialog.
  useConditionSound(live ? alerts.data?.plan_conditions : undefined, day)
  // What a size is weighted by (CTX-1). With no day there is nothing to size, so nothing is read.
  const weights = useWeightInputs(day === null ? undefined : accountId, alerts.data?.guard ?? null)
  return (
    <DayGuardContext.Provider value={{ alerts, weights, live, ownRead: own }}>
      <MtReadScope accountId={accountId} day={day} status={live ? (alerts.data?.guard ?? null) : null} instruments={instruments}>{children}</MtReadScope>
    </DayGuardContext.Provider>
  )
}

/** Null outside a day panel. */
export function useDayGuard(): DayGuard | null {
  return useContext(DayGuardContext)
}

/**
 * **Today's status, from today's OWN read** (D-1161) — null on a past day's panel (a record, never about now), and until
 * today's first read has answered: on the way from another day's tab its answer stands for one round trip, and what it said
 * is not today's. "Cannot tell" is never flat — «کارنامهٔ روز» reads its open positions here (BATCH 6's NOTE 4, his word).
 */
export function todaysStatus(guard: DayGuard | null): GuardStatus | null {
  return guard !== null && guard.live && guard.ownRead ? (guard.alerts.data?.guard ?? null) : null
}

/**
 * What sizing reads while the guard is watching this account on today's view — or null, and the card says
 * «فقط امروز و با نگهبان روشن».
 */
export function watchedSizing(guard: DayGuard | null, accountId: string) {
  const status = guard?.alerts.data?.guard
  if (guard === null || !guard.live || status?.state !== 'watching' || status.account_id !== accountId) return null
  return { budget: status.budget, sizing: status.sizing, prop: status.prop, propDrawdown: status.prop_drawdown ?? null, weights: guard.weights, balanceAtDayStartMinor: status.balance_at_day_start_minor }
}
