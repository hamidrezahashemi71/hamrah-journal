import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

import type { Card } from '../../../shared/schemas/card.ts'
import type { ExecutorOrder } from '../../../shared/schemas/executor-order.ts'
import type { PlanHandHold } from '../../../shared/schemas/plan-hand-hold.ts'
import type { PlanSweep } from '../../../shared/schemas/plan-sweep.ts'
import { readExecutorAccount } from './api.ts'
import { useOrderEndToasts, type PlanOfOrder } from './orderEndToast.ts'
import { useDayOrders } from './useDayOrders.ts'

/**
 * **What the day's plan cards know of the executor** (EXEC-1, PLAN-SWEEP) — read with the day (its plans' requests and
 * sweep rows ride on the day's payload, D-036: no fetch per card) and the account's switch, read once per account.
 * `changed` re-reads the day, as every write on a card does. **While an order of the day may still move the scope reads them
 * again itself** (`useDayOrders`, ORDER-END-1): once for the day, so every card of it — open, folded or «فشرده» — is as fresh.
 */
export interface PlanExecutorView {
  readonly accountId: string
  /** «اجرای پلن از ژورنال» — the button is drawn only while it is on (spec §5). */
  readonly enabled: boolean
  readonly currency: string
  readonly ordersOf: (planId: string) => readonly ExecutorOrder[]
  /** The moment those orders were last asked for (`useDayOrders`). */
  readonly readAt: number
  readonly sweepOf: (cardId: string) => PlanSweep | null
  /** His «دستی گذاشتم» on a plan (UX-11A2, 0078) — held or released; null when he never held it. */
  readonly handHoldOf: (cardId: string) => PlanHandHold | null
  readonly changed: () => void
  /**
   * The orders «تغییر شرط‌های لغو» is cancelling and sending again right now (EXEC-CANCEL-1): the dialog speaks for their
   * cancel, so the primary's watch says nothing of it meanwhile (D-818).
   */
  readonly replacing: ReadonlySet<string>
  readonly setReplacing: (orderId: string, on: boolean) => void
}

const NONE: PlanExecutorView = {
  accountId: '', enabled: false, currency: '', ordersOf: () => [], readAt: 0, sweepOf: () => null, handHoldOf: () => null, changed: () => undefined,
  replacing: new Set(), setReplacing: () => undefined,
}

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
  /** The day's orders, asked again — the day's own read, stable from render to render. */
  readonly readOrders: (signal: AbortSignal) => Promise<readonly ExecutorOrder[]>
  readonly changed: () => void
  /** The day's cards — what an ended order's toast names of its plan (ORDER-END-1 part 2, D-1138). */
  readonly plans?: readonly Pick<Card, 'id' | 'ref' | 'symbol' | 'direction'>[] | undefined
  readonly children: ReactNode
}

/** The day's scope: the switch read once per account; a read that fails leaves the button off — never on by a guess. */
export function PlanExecutorScope({ accountId, currency, orders, sweeps, holds, readOrders, changed, plans, children }: ScopeProps) {
  const [enabled, setEnabled] = useState(false)
  useEffect(() => {
    const abort = new AbortController()
    setEnabled(false)
    readExecutorAccount(accountId, abort.signal).then((view) => { setEnabled(view.executor_enabled === 1) }, () => { setEnabled(false) })
    return () => { abort.abort() }
  }, [accountId])
  const [replacing, setReplacingSet] = useState<ReadonlySet<string>>(() => new Set())
  const setReplacing = useCallback((orderId: string, on: boolean) => {
    setReplacingSet((current) => {
      const next = new Set(current)
      if (on) next.add(orderId)
      else next.delete(orderId)
      return next
    })
  }, [])
  const now = useDayOrders(orders, readOrders, changed)
  // ORDER-END-1 part 2 (D-1138): an order of the day's plans that ended unfilled says so in a toast, once — the window's own line.
  const byId = useMemo(() => new Map((plans ?? []).map((plan) => [plan.id, plan])), [plans])
  const planOf = useCallback((planId: string | null): PlanOfOrder | null => (planId === null ? null : byId.get(planId) ?? null), [byId])
  useOrderEndToasts(accountId, now.orders, planOf)
  const value: PlanExecutorView = {
    accountId, enabled, currency, changed, replacing, setReplacing, readAt: now.readAt,
    ordersOf: (planId) => now.orders.filter((order) => order.plan_card_id === planId),
    sweepOf: (cardId) => (sweeps ?? []).find((sweep) => sweep.card_id === cardId) ?? null,
    handHoldOf: (cardId) => (holds ?? []).find((hold) => hold.card_id === cardId) ?? null,
  }
  return <PlanExecutorContext.Provider value={value}>{children}</PlanExecutorContext.Provider>
}
