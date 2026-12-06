import { brokerStampIso } from '../../shared/broker-clock.ts'
import { brokerDayOfUnix } from '../../shared/broker-day.ts'
import { kindFilledFrom } from '../../shared/card-kinds/index.ts'
import { daySummary, dealsOfEndedDay } from '../../shared/live-guard/day-summary.ts'
import type { Alert, GuardFacts, TradeNotes } from '../../shared/live-guard/facts.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { AlertEvent } from '../../shared/schemas/alert-event.ts'
import { sideOfDeal, type Deal, type DealsSnapshot } from '../../shared/schemas/deal.ts'
import type { RecorderFileEntry } from '../../shared/stops/recorder-file.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { listAlertsOfBrokerDay, listCountedAlertsOfBrokerDay } from '../repository/alert-events.ts'
import { countExecutorTickets } from '../repository/executor-orders.ts'
import { listNotesByTicket } from '../repository/trade-reasons.ts'
import { autoRecord } from './auto-record.ts'

/**
 * **What the tick does for the journal's cards** (5L-B) — beside `tick.ts`, which judges: when to look for deals to
 * record, which `#trade`s still lack a reason, and the line for a broker day that has ended.
 *
 * - **A look is made when something changed** — the deals read, a stop, the recorder's files, the broker day — and
 *   not again until something does: the proposal reads the journal, and a quiet tick has nothing new to find. A look
 *   that threw is the same: reported, said once as R19, and made again when MetaTrader next changes (D-428, M2).
 * - **`recordedAt` is when a look last wrote a card.** The day view reads it beside the alerts and re-reads its cards
 *   and the reconciliation when it moves, so what was written without a press appears without a reload. It is this
 *   process's memory only: after a restart it is null until the next write.
 * - **The first write of a day takes a backup**, as a write through the app does (`afterWrite`, D-212): the timer's
 *   writes do not pass the app's middleware, so they are handed to the same hook here.
 */
export interface RecordingDeps {
  readonly db: Db
  readonly newId: () => string
  /** The daily backup's hook (`createDailyBackup().afterWrite`), called after a look that wrote. Never throws. */
  readonly afterWrite?: () => void
  readonly report?: (cause: unknown) => void
}

export interface Look {
  readonly account: Account
  readonly snapshot: DealsSnapshot
  readonly brokerDay: string
  readonly recorder: readonly RecorderFileEntry[] | null
  readonly now: Date
  /** Whatever a new look depends on, as one string: the live snapshot's key, the stops, when the recorder was read. */
  readonly signature: string
}

export interface Recording {
  /** The alerts for rows that could not be written (R19) — the last look's, on every tick, until something changes. */
  look(input: Look): readonly Alert[]
  recordedAt(): string | null
  /** How many looks of this run wrote a card — it moves on each, whatever the clock says (D-1176). */
  writes(): number
  /** What each position's `#trade` still lacks of his own — for the positions with a closing deal today (R17). */
  reasons(account: Account, snapshot: DealsSnapshot, closings: readonly Deal[]): GuardFacts['trades']
  /** The ended broker day's line (R18), once, on the first tick that can write it; null on every other. */
  summary(account: Account, snapshot: DealsSnapshot, dayStartUnix: number, now: Date): AlertEvent | null
}

export function createRecording(deps: RecordingDeps): Recording {
  let looked: { readonly key: string; readonly unrecorded: readonly Alert[] } | null = null
  let recordedAt: string | null = null
  let wrote = 0
  let summarised: string | null = null
  const tradeKind = kindFilledFrom('DEAL', 'opening')

  const notesOf = (account: Account, openings: readonly Deal[]): Map<string, TradeNotes> =>
    tradeKind === null ? new Map<string, TradeNotes>() : listNotesByTicket(deps.db, account.id, tradeKind.id, openings.map((deal) => deal.ticket))

  return {
    look({ account, snapshot, brokerDay, recorder, now, signature }) {
      // The executor's orders are part of what a look reads (D-708): an order the ledger learns after its fill was read
      // is a new look, so that trade is linked to its plan on the next tick, not at the next move in MetaTrader (UX-9 4a).
      const key = `${account.id}|${brokerDay}|${signature}|${String(countExecutorTickets(deps.db, account.id))}`
      // The same answer until something changes: the alert's own key stores it once, and a tick whose transaction
      // failed after this look hands it on again (`data-integrity-reviewer`, 5L-B).
      if (looked?.key === key) return looked.unrecorded
      try {
        const { written, unrecorded } = autoRecord({ db: deps.db, account, snapshot, brokerDay, recorder, now, newId: deps.newId })
        looked = { key, unrecorded }
        if (written.length > 0) {
          recordedAt = nowIsoWithOffset(now)
          wrote += 1
          deps.afterWrite?.()
        }
      } catch (cause: unknown) {
        // Recording never stops the judging: the look is reported, said once as R19, and made again when MetaTrader
        // next changes — not every five seconds.
        ;(deps.report ?? console.error)(cause)
        looked = { key, unrecorded: [{ rule: 'R19', level: 2, subject: '', step: 0, measured: { reason: 'recording-failed' } }] }
      }
      return looked.unrecorded
    },

    recordedAt: () => recordedAt,
    writes: () => wrote,

    reasons(account, snapshot, closings) {
      const closed = new Set(closings.map((deal) => deal.position_id))
      const openings = snapshot.deals.filter((deal) => closed.has(deal.position_id) && sideOfDeal(deal.entry) === 'opening')
      const notes = notesOf(account, openings)
      const trades = new Map<number, TradeNotes & { opened_broker_time_unix: number }>()
      // A position's first opening deal is its `#trade`'s; a later one of the same position names no card of its own.
      for (const deal of [...openings].sort((a, b) => a.broker_time_unix - b.broker_time_unix)) {
        const card = notes.get(deal.ticket)
        if (card !== undefined && !trades.has(deal.position_id)) trades.set(deal.position_id, { opened_broker_time_unix: deal.broker_time_unix, ...card })
      }
      return trades
    },

    summary(account, snapshot, dayStartUnix, now) {
      const endedDay = brokerDayOfUnix(dayStartUnix - 1)
      const key = `${account.id}|${endedDay}`
      if (summarised === key) return null
      const fired = listAlertsOfBrokerDay(deps.db, account.id, endedDay)
      const deals = dealsOfEndedDay(snapshot.deals, dayStartUnix)
      // The day's line counts the trades without a reason, and only that (§44): a setup or a plan answer is not in it.
      const reasons = (): Map<string, boolean> =>
        new Map([...notesOf(account, deals.filter((deal) => sideOfDeal(deal.entry) === 'opening'))].map(([ticket, card]) => [ticket, card.has_reason]))
      // The raw rows say whether the line exists (a voided one is never written again); it COUNTS no voided alert (D-1008).
      const counted = () => listCountedAlertsOfBrokerDay(deps.db, account.id, endedDay).length
      const line = fired.some((alert) => alert.rule === 'R18') ? null : daySummary({ deals, alerts: counted(), reasons: reasons() })
      // Done only once the row is there, or there is nothing to say: a tick that failed to store it writes it again.
      if (line === null) return (summarised = key, null)
      // Stored under the day it is about, at that day's last second on the broker's clock, and on that day's tab.
      return { id: deps.newId(), account_id: account.id, ...line, broker_day: endedDay, broker_time: brokerStampIso(dayStartUnix - 1), day: endedDay, occurred_at: nowIsoWithOffset(now) }
    },
  }
}
