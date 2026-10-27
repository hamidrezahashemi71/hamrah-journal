import type { Card } from '../../../../shared/schemas/card.ts'

/**
 * **What the broker said about a card, beside what he wrote** (day 23A) — the three columns a deal fill
 * writes and no box sets: the commission and swap it charged, and its own clock's stamp (0012, D-286).
 *
 * Kind-agnostic on purpose: today only a `#trade` holds them, and 23B widens the same three to a
 * `#result`. Which kind may carry them is the schema's (0012's CHECKs), never this module's.
 */
export type BrokerFacts = Pick<Card, 'commission_minor' | 'swap_minor' | 'mt5_broker_time'>

/** Whether anything is there to show — absent is absent, never a row of zeros nobody read. */
export function hasBrokerFacts(facts: Partial<BrokerFacts> | undefined): facts is Partial<BrokerFacts> {
  return (
    facts !== undefined &&
    [facts.commission_minor, facts.swap_minor, facts.mt5_broker_time].some((value) => value !== null && value !== undefined)
  )
}

/**
 * The broker's stamp as it reads beside the card's own time: `11:35:33`, or with its date when the broker's
 * date is not the day the card is filed under (`2026-10-05 23:50:00`) — the New York close, mostly, and the
 * one case a time alone would misstate. The stamp carries no offset and is never converted here (D-276).
 * **Never the date while a random simulator day is `veiled`** (WRAP-3-LIVE item 00, §86's ruling): the time alone.
 */
export function brokerClockText(stamp: string, day: string, dates: DateShown = 'shown'): string {
  const [date = '', time = ''] = stamp.split('T')
  return date === day || dates === 'veiled' ? time : `${date} ${time}`
}

/** Whether a card may name a date — `veiled` only while the simulator plays a day with its dates hidden (D-759). */
export type DateShown = 'shown' | 'veiled'

/** The whole stamp, for the form's read-out — where the screen is compared with the row (`screen-vs-row.ts`). */
export function brokerStampText(stamp: string): string {
  return stamp.replace('T', ' ')
}
