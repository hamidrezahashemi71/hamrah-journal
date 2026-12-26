/**
 * **The day stop: the broker day's losing trades as events, and when they end the day** (SIZE-CEIL-1, D-1252) — the chat's
 * protocol section 11, `risk_state.py`'s `day_stop`. Pure: it says, and ends nothing (`day_end` is his press).
 *
 * - A losing trade is a closed trade with a negative net.
 * - Losing trades of one symbol **and side** whose closes are within `groupSeconds` of the event's last close are one event:
 *   the two halves of one plan stopped together. Only the latest event can be joined, as in the script.
 * - `groupSeconds` of 0 never groups, two closes of the same second included — the setting's own word for "off".
 * - The day ends at the close of the trade that opens event number `losses`.
 */
export interface ClosedTrade {
  readonly symbol: string
  readonly direction: 'LONG' | 'SHORT'
  /** The broker time of its last close. */
  readonly closed_broker_unix: number
  /** The whole trade: every close of it and its own commission and swap, as its own card says it. */
  readonly net_minor: number
  /** Net over the risk of the stop when set; null with no such risk. */
  readonly r_hundredths: number | null
}

export interface LossEvent {
  readonly symbol: string
  readonly direction: 'LONG' | 'SHORT'
  readonly first_broker_unix: number
  readonly last_broker_unix: number
  readonly net_minor: number
  /** How many trades it holds: 2 for a plan's two halves. */
  readonly trades: number
}

export interface DayStop {
  readonly events: readonly LossEvent[]
  /** Null while the day is open, and always when the rule is off. */
  readonly ended_broker_unix: number | null
}

export interface DayStopRule {
  /** Null: the rule is off. */
  readonly losses: number | null
  readonly groupSeconds: number
}

export function dayStopOf(closedToday: readonly ClosedTrade[], rule: DayStopRule): DayStop {
  const events: LossEvent[] = []
  for (const trade of closedToday.filter((one) => one.net_minor < 0).toSorted((a, b) => a.closed_broker_unix - b.closed_broker_unix)) {
    const last = events.at(-1)
    if (last !== undefined && joins(last, trade, rule.groupSeconds)) {
      events[events.length - 1] = { ...last, last_broker_unix: trade.closed_broker_unix, net_minor: last.net_minor + trade.net_minor, trades: last.trades + 1 }
    } else {
      events.push({
        symbol: trade.symbol, direction: trade.direction, first_broker_unix: trade.closed_broker_unix, last_broker_unix: trade.closed_broker_unix,
        net_minor: trade.net_minor, trades: 1,
      })
    }
  }
  return { events, ended_broker_unix: rule.losses === null ? null : events[rule.losses - 1]?.first_broker_unix ?? null }
}

function joins(last: LossEvent, trade: ClosedTrade, groupSeconds: number): boolean {
  return groupSeconds > 0 && last.symbol === trade.symbol && last.direction === trade.direction
    && trade.closed_broker_unix - last.last_broker_unix <= groupSeconds
}
