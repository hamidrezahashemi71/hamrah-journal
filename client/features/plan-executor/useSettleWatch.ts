import { useEffect, useRef, useState } from 'react'

import { areHalves } from '../../../shared/executor/order-pairs.ts'
import { turnUpNoticeOf } from '../../../shared/executor/turn-up-notice.ts'
import type { DoubtLook } from '../../../shared/executor/plan-orders.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { isLive, type ExecutorOrder } from '../../../shared/schemas/executor-order.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { useToast } from '../../design/index.ts'
import { readPreflight } from './api.ts'
import { PLAN_EXECUTOR_WORDS } from './locale/index.ts'
import { turnedUpOf } from './settleWatch.ts'

/** How often the line and the send dialog look again at what is still being settled — the server's own pass, 5 s. */
export const SETTLE_REFRESH_MS = 5_000

/**
 * **What the journal's look for a doubt has found so far** (EXEC-SENT-1, D-1106) — when it last read MetaTrader's deals, and the
 * card that holds the order (V7) — read from the send dialog's own answer (S7's row), so the line and the dialog never say it
 * differently. Null for no doubt, before the first answer, and where S7 speaks of another order.
 */
export function useDoubtLook(planId: string, orderId: string | null): DoubtLook | null {
  const [seen, setSeen] = useState<{ readonly order: string; readonly look: DoubtLook | null } | null>(null)
  useEffect(() => {
    if (orderId === null) return undefined
    const abort = new AbortController()
    const read = (): void => {
      readPreflight(planId, {}, abort.signal).then(({ verdict }) => {
        const reason = verdict.rows.find((row) => row.gate === 'S7')?.reason
        setSeen({ order: orderId, look: reason?.key === 'plan-unknown' && reason.order === orderId ? reason.look : null })
      }, () => null)
    }
    read()
    const timer = window.setInterval(read, SETTLE_REFRESH_MS)
    return () => { window.clearInterval(timer); abort.abort() }
  }, [planId, orderId])
  return seen !== null && seen.order === orderId ? seen.look : null
}

/**
 * **An order recorded as not placed turned up** (EXEC-SENT-1, D-1106; §152 strings 8 and 8b) — one `error` toast, the desktop
 * window's own sentences, when this mount sees it; it stays until he closes it.
 */
export function useTurnUp(plan: Card, sends: readonly ExecutorOrder[]): void {
  const words = useWords(PLAN_EXECUTOR_WORDS)
  const say = useToast()
  const seen = useRef<readonly ExecutorOrder[] | undefined>(undefined)
  useEffect(() => {
    const found = turnedUpOf(seen.current, sends)
    seen.current = sends
    for (const order of found) {
      const anotherLive = sends.some((one) => one.id !== order.id && !areHalves(one, order) && isLive(one.status))
      const { lines } = turnUpNoticeOf({ ticket: order.order_ticket ?? '', plan: plan.ref, anotherLive, atBroker: '' }, words.turnUp)
      say({ key: `executor-turn-up-${order.id}`, tone: 'error', text: lines.join(' ') })
    }
  })
}
