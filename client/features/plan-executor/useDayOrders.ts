import { useEffect, useState } from 'react'

import type { ExecutorOrder } from '../../../shared/schemas/executor-order.ts'
import { askedInOrder, movedSince, ordersNow, type SeenOrders } from './dayOrders.ts'
import { watchedAt } from './settleWatch.ts'

/** How often the day asks for its answers while an order may still move — the server's own pass reads the EA's files at 5 s. */
const LIVE_REFRESH_MS = 5_000
const NONE: readonly ExecutorOrder[] = []

export interface DayOrders {
  readonly orders: readonly ExecutorOrder[]
  /** The moment of the latest answer — what a line judges a cancel's wait at («… — پاسخی نیامد», EXEC-CANCEL-1). */
  readonly readAt: number
}

/**
 * **The day's orders, watched once for every card** (ORDER-END-1 part 1, D-1111; his defect of 2026-11-26) — ONE timer and ONE read
 * at the day's level while any of its orders may still move (`watchedAt`: live, a doubt, or not placed and inside its window);
 * none otherwise. It had been each card's status line (`ExecutorLine`), which a «فشرده» row does not draw — so that row's
 * primary kept «لغو سفارش» over an order the server knew was gone. What an answer changed re-reads the day, as every write does.
 *
 * `read` is the caller's — the day's own read, no route of this — and must be stable, as `changed` is: a new one restarts the
 * timer. A failed read keeps what was last known, and the next one asks again. The one timer here is the browser's, as the day
 * rules' minute is (D-670): nothing on the server waits on it.
 */
export function useDayOrders(
  fromDay: readonly ExecutorOrder[] = NONE,
  read: (signal: AbortSignal) => Promise<readonly ExecutorOrder[]>,
  changed: () => void,
): DayOrders {
  const [seen, setSeen] = useState<SeenOrders | null>(null)
  const [readAt, setReadAt] = useState(() => Date.now())
  const orders = ordersNow(fromDay, seen)
  const watched = watchedAt(orders, readAt)

  useEffect(() => {
    if (!watched) return undefined
    const abort = new AbortController()
    const order = askedInOrder()
    let last = fromDay
    const timer = window.setInterval(() => {
      const asked = order.ask()
      read(abort.signal).then((answer) => {
        if (abort.signal.aborted || !order.takes(asked)) return
        setSeen({ after: fromDay, orders: answer })
        setReadAt(Date.now())
        const moved = movedSince(last, answer)
        last = answer
        if (moved) changed()
      }, () => null)
    }, LIVE_REFRESH_MS)
    return () => {
      window.clearInterval(timer)
      abort.abort()
    }
  }, [watched, fromDay, read, changed])

  return { orders, readAt }
}
