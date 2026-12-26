import { newestSendOf } from '../../../shared/executor/order-pairs.ts'
import { isLive, type ExecutorOrder } from '../../../shared/schemas/executor-order.ts'
import { lineKeyOf } from './settleWatch.ts'

/**
 * **What the day knows of its plans' orders, between two reads of the day** (ORDER-END-1 part 1, D-1111) — pure; `useDayOrders` is the
 * clock and the read. Nothing here is per card: one answer for the whole day, whatever its density.
 */
export interface SeenOrders {
  /** The day's own read this answer was asked after — a newer read of the day wins over it, whenever it arrives. */
  readonly after: readonly ExecutorOrder[]
  readonly orders: readonly ExecutorOrder[]
}

/** The orders in force: the watch's latest answer, unless the day has been read again since it was asked. */
export const ordersNow = (fromDay: readonly ExecutorOrder[], seen: SeenOrders | null): readonly ExecutorOrder[] =>
  (seen !== null && seen.after === fromDay ? seen.orders : fromDay)

/**
 * **Answers are taken in the order they were asked** — one that arrives after a later-asked one is dropped: a read that stalled
 * would otherwise draw an order that is gone as waiting again, for the moment until the next. A read never answered holds up none.
 */
export interface Asked {
  readonly ask: () => number
  readonly takes: (asked: number) => boolean
}

export function askedInOrder(): Asked {
  let last = 0
  let taken = 0
  return {
    ask: () => (last += 1),
    takes: (asked) => {
      if (asked < taken) return false
      taken = asked
      return true
    },
  }
}

/** Whether an answer changed anything a card reads of its orders — then the whole day is read again, as after any write. */
export const movedSince = (before: readonly ExecutorOrder[], now: readonly ExecutorOrder[]): boolean => lineKeyOf(before) !== lineKeyOf(now)

/**
 * **The end a compact row marks** (the queue's "one short mark"): the newest order of the plan, once it is over — filled, removed,
 * expired, refused or never sent. Null while it is live, for a plan never sent, and for DRY_RUN's answer (nothing was there).
 * Of a two-target send (D-1239): null while either half is live; then the filled half, else half 2.
 */
export function orderEndOf(sends: readonly ExecutorOrder[]): ExecutorOrder | null {
  const { send } = newestSendOf(sends)
  if (send.some((one) => isLive(one.status))) return null
  const newest = send.find((one) => one.status === 'FILLED') ?? sends[0] ?? null
  return newest === null || newest.status === 'WOULD_PLACE' ? null : newest
}
