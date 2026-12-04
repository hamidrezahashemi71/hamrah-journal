import { useEffect, useRef, useState } from 'react'

import { orderEndToTell } from '../../../shared/live-guard/order-end.ts'
import { ORDER_END_WORDS, orderEndWhyText, type OrderEndWords } from '../../../shared/live-guard/order-end-words.ts'
import { isLive, type ExecutorOrder, type ExecutorStatus } from '../../../shared/schemas/executor-order.ts'
import { localDateTime } from '../../../shared/time.ts'
import { useLanguage } from '../../app/locale/useWords.ts'
import { useToast } from '../../design/index.ts'
import { readVoices } from '../settings/index.ts'

/** What the toast says of the plan an order was sent from — the day's own card. */
export interface PlanOfOrder {
  readonly ref: string | null
  readonly symbol: string | null
  readonly direction: 'LONG' | 'SHORT' | null
}

/**
 * **The orders that ended unfilled since the day's orders were last seen** (ORDER-END-1 part 2, D-1138) — pure. One the page saw
 * live (SENT or PLACED) and now ended in a way he is told of (`orderEndToTell`, the window's own rule: never his own cancel, a
 * hand removal, a doubt, or an end more than two minutes old). **Never on the first orders a mount sees** (`before` null): a
 * page opened after an end raises none — the card's line says it. Never twice (`told`).
 */
export function endsToToast(before: ReadonlyMap<string, ExecutorStatus> | null, orders: readonly ExecutorOrder[], nowMs: number, told: ReadonlySet<string>): readonly ExecutorOrder[] {
  if (before === null) return []
  return orders.filter((order) => {
    const was = before.get(order.id)
    return was !== undefined && isLive(was) && !told.has(order.id) && orderEndToTell(order, nowMs) !== null
  })
}

/** The toast's line — the window's: «13:10 · برداشته شد: Bid به 3564.50 رسید · XAUUSD خرید · P-CSSP2». */
export function orderEndToastText(order: ExecutorOrder, plan: PlanOfOrder | null, words: OrderEndWords, nowMs: number): string | null {
  const told = orderEndToTell(order, nowMs)
  if (told === null) return null
  const side = plan?.direction == null ? null : words.side[plan.direction]
  const symbol = [plan?.symbol ?? null, side].filter((part) => part !== null).join(' ')
  return words.line([localDateTime(new Date(told.endedMs).toISOString()).slice(11, 16), orderEndWhyText(told.why, words), symbol, plan?.ref ?? null])
}

/**
 * **One toast on the day's page when an order of its plans ends unfilled** (his ruling of 2026-11-26 14:49) — the same line as the
 * desktop window, once per end, by the account's `order_end_sound` (read once per account through the voices block's read; until
 * it is read, or when the read fails, no toast — the window decides on its own read). It needs the day drawn; the window does not.
 */
export function useOrderEndToasts(accountId: string, orders: readonly ExecutorOrder[], planOf: (planId: string | null) => PlanOfOrder | null): void {
  const say = useToast()
  const language = useLanguage()
  const [on, setOn] = useState<boolean | null>(null)
  const before = useRef<ReadonlyMap<string, ExecutorStatus> | null>(null)
  const told = useRef(new Set<string>())

  useEffect(() => {
    const abort = new AbortController()
    setOn(null)
    before.current = null
    readVoices(accountId, abort.signal).then((voices) => { setOn(voices.order_end_sound === 1) }, () => { setOn(null) })
    return () => { abort.abort() }
  }, [accountId])

  useEffect(() => {
    const nowMs = Date.now()
    const ended = endsToToast(before.current, orders, nowMs, told.current)
    before.current = new Map(orders.map((order) => [order.id, order.status]))
    for (const order of ended) {
      told.current.add(order.id)
      const text = orderEndToastText(order, planOf(order.plan_card_id), ORDER_END_WORDS[language], nowMs)
      if (on === true && text !== null) say({ key: `order-end-${order.id}`, tone: 'info', text })
    }
  }, [orders, on, planOf, language, say])
}
