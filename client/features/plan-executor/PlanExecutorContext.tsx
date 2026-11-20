import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'

import type { ExecutorOrder } from '../../../shared/schemas/executor-order.ts'
import type { PlanHandHold } from '../../../shared/schemas/plan-hand-hold.ts'
import type { PlanSweep } from '../../../shared/schemas/plan-sweep.ts'
import { readExecutorAccount } from './api.ts'

/**
 * **What the day's plan cards know of the executor** (EXEC-1, PLAN-SWEEP) — read with the day (its plans' requests and
 * sweep rows ride on the day's payload, D-036: no fetch per card) and the account's switch, read once per account.
 * `changed` re-reads the day, as every write on a card does.
 */
export interface PlanExecutorView {
  readonly accountId: string
  /** «اجرای پلن از ژورنال» — the button is drawn only while it is on (spec §5). */
  readonly enabled: boolean
  readonly currency: string
  readonly ordersOf: (planId: string) => readonly ExecutorOrder[]
  readonly sweepOf: (cardId: string) => PlanSweep | null
  /** His «دستی گذاشتم» on a plan (UX-11A2, 0078) — held or released; null when he never held it. */
  readonly handHoldOf: (cardId: string) => PlanHandHold | null
  readonly changed: () => void
}

const NONE: PlanExecutorView = { accountId: '', enabled: false, currency: '', ordersOf: () => [], sweepOf: () => null, handHoldOf: () => null, changed: () => undefined }

export const PlanExecutorContext = createContext<PlanExecutorView>(NONE)

export function usePlanExecutor(): PlanExecutorView {
  return useContext(PlanExecutorContext)
}

interface ScopeProps {
  readonly accountId: string
  readonly currency: string
  readonly orders: readonly ExecutorOrder[] | undefined
  readonly sweeps: readonly PlanSweep[] | undefined
  readonly holds?: readonly PlanHandHold[] | undefined
  readonly changed: () => void
  readonly children: ReactNode
}

/** The day's scope: the switch read once per account; a read that fails leaves the button off — never on by a guess. */
export function PlanExecutorScope({ accountId, currency, orders, sweeps, holds, changed, children }: ScopeProps) {
  const [enabled, setEnabled] = useState(false)
  useEffect(() => {
    const abort = new AbortController()
    setEnabled(false)
    readExecutorAccount(accountId, abort.signal).then((view) => { setEnabled(view.executor_enabled === 1) }, () => { setEnabled(false) })
    return () => { abort.abort() }
  }, [accountId])
  const value: PlanExecutorView = {
    accountId, enabled, currency, changed,
    ordersOf: (planId) => (orders ?? []).filter((order) => order.plan_card_id === planId),
    sweepOf: (cardId) => (sweeps ?? []).find((sweep) => sweep.card_id === cardId) ?? null,
    handHoldOf: (cardId) => (holds ?? []).find((hold) => hold.card_id === cardId) ?? null,
  }
  return <PlanExecutorContext.Provider value={value}>{children}</PlanExecutorContext.Provider>
}
