import { occurredAtFor } from '../../shared/broker-clock.ts'
import { brokerDayOfUnix } from '../../shared/broker-day.ts'
import { getCardKind } from '../../shared/card-kinds/index.ts'
import { offsetFor, type Measurement } from '../../shared/clock-history.ts'
import type { BreakoutSnapshot } from '../../shared/schemas/breakout.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { brokerSecondsOf } from '../../shared/trade-stamps/broker-wall.ts'

/**
 * **The moment, on the broker's clock — or null while it cannot be known yet** (BRK-1, D-872; shared with BRK-2's stamp,
 * D-878). A kind whose moment is its entry (the #trade) is read at MetaTrader's own stamp, exactly, and waits for it; any
 * other at its stored instant, placed by the offset of its own broker date. Either way the clock must have been measured
 * on or after that date.
 */
export function brokerMomentOf(card: Card, snapshot: BreakoutSnapshot, offsets: readonly Measurement[]): { readonly asOf: number; readonly asOfIso: string } | null {
  const [first, ...rest] = offsets
  if (first === undefined) return null
  const atEntry = getCardKind(card.kind).breakout === 'at-entry'
  if (atEntry && card.mt5_broker_time === null) return null
  const asOf = brokerSecondsOf({ occurred_at: snapshot.as_of, mt5_broker_time: atEntry ? card.mt5_broker_time : null }, offsets)
  if (asOf === null || !measuredBy(asOf, offsets)) return null
  return { asOf, asOfIso: atEntry ? occurredAtFor(asOf, offsetFor(asOf, [first, ...rest]).offset_minutes) : snapshot.as_of }
}

/** A broker time's instant, by the offset of its own date — null until the clock was measured on or after that date. */
export function instantOf(brokerUnix: number, offsets: readonly Measurement[]): string | null {
  const [first, ...rest] = offsets
  if (first === undefined || !measuredBy(brokerUnix, offsets)) return null
  return occurredAtFor(brokerUnix, offsetFor(brokerUnix, [first, ...rest]).offset_minutes)
}

const measuredBy = (brokerUnix: number, offsets: readonly Measurement[]): boolean => offsets.some((measured) => measured.broker_day >= brokerDayOfUnix(brokerUnix))
