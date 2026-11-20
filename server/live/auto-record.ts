import { brokerDayOfUnix, brokerMidnight, DAY_SECONDS } from '../../shared/broker-day.ts'
import { kindFilledFrom } from '../../shared/card-kinds/index.ts'
import { proposeSync } from '../../shared/day-sync/propose.ts'
import { dependsOn, type SyncRow } from '../../shared/day-sync/proposal.ts'
import { positionSubject, type Alert } from '../../shared/live-guard/facts.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { DealsSnapshot } from '../../shared/schemas/deal.ts'
import type { RecorderFileEntry } from '../../shared/stops/recorder-file.ts'
import { bindingOf } from '../../shared/terminal-fill.ts'
import type { Db } from '../db/connection.ts'
import { daySyncFingerprint } from '../domain/day-sync-fingerprint.ts'
import { planSync } from '../domain/sync-plan.ts'
import { applyDaySyncWrites, listLiveCardsFrom } from '../repository/card-batch.ts'
import { readSyncFacts, readSyncJournal } from '../repository/sync-journal.ts'

/**
 * **Automatic recording: MetaTrader's deals of the broker day become `#trade` and `#result` cards, without a press**
 * (5L-B; spec §1.5 and §3 L-B, owner's rulings of 2026-10-08 and 2026-10-11). Called by the live guard's tick, with the
 * deals it has just read.
 *
 * **It is the day sync, confirmed by nobody** — the same proposal (`proposeSync`), the same plan (`planSync`), the same
 * one transaction (`applyDaySyncWrites`). So a card written here is the card his own confirm would have written, the
 * tickets make a second look write nothing, and a day sync afterwards finds nothing to do.
 *
 * What it may tick is narrower than what he may:
 * - **only rows the proposal offers ticked** — so never a card he deleted or destroyed, and never beside a card he
 *   typed (the sync's two skip defaults, D-324 and R-a);
 * - **only a `#trade` and a `#result`** — a `#plan` is a decision and is never written by itself (spec §1.5), nor a
 *   deposit;
 * - **only the deals of the current broker day** — every older day stays the day sync's, the catch-up and repair path;
 *   a deal of the day before that is still unwritten is said (R19), so one made seconds before the midnight is not lost
 *   in silence;
 * - never a link to a card he typed, never a plan closed, never "not an add";
 * - **never held back by a `#plan`** (5L-B-fix, owner's ruling 2026-10-11 — plan first, then the entry, is how he
 *   trades). A live plan holding the deal's `ORDER:` or `POSITION:` ticket is the trade's plan, by the ticket; a plan he
 *   typed is never linked by a guess, and a pending order whose plan is not in the journal yet is no reason to wait:
 *   the trade is written without a link, which stays settable once (`linkTradeToPlan`) — by the day sync that writes
 *   that plan, by the proposal on the card, or in the trade's form;
 * - the stops, into blank columns only, for the positions that traded today: he sets his stop minutes after the entry
 *   (Addendum A), so the card written at the entry takes it on a later look.
 *
 * **A row of today it could not write is said, never skipped silently**: an R19 alert naming the position and the
 * reason (owner's ruling: a fee charged; and by the same path an unknown symbol, a card he typed beside it, a trade
 * that is not in the journal). The day sync shows the same row with the same reason, and is where he settles it.
 */
export interface AutoRecordInput {
  readonly db: Db
  readonly account: Account
  /** The deals read the tick is judging — every deal since the account opened, which is what numbers a pyramid's legs. */
  readonly snapshot: DealsSnapshot
  /** The broker day now, `YYYY-MM-DD`. */
  readonly brokerDay: string
  /** The recorder's event files as last read; null when they were not — then only an opening order's stop is known. */
  readonly recorder: readonly RecorderFileEntry[] | null
  readonly now: Date
  readonly newId: () => string
  /**
   * The simulator's mechanical player only (SIM-4): also close each plan whose order ended unfilled — the day sync's
   * own closure rows. His journal never sets it: there a plan is closed by the day sync he confirms, never by itself.
   */
  readonly closeEnded?: boolean
}

export interface AutoRecorded {
  readonly written: Card[]
  /** One per position of today with a row that was not written and should have been. */
  readonly unrecorded: readonly Alert[]
}

const NOTHING: AutoRecorded = { written: [], unrecorded: [] }

export function autoRecord({ db, account, snapshot, brokerDay, recorder, now, newId, closeEnded = false }: AutoRecordInput): AutoRecorded {
  const kinds = new Set([kindFilledFrom('DEAL', 'opening')?.id, kindFilledFrom('DEAL', 'closing')?.id])
  const login = snapshot.account.number
  const facts = readSyncFacts(db, account, login)
  const offered = proposeSync({
    snapshot,
    ...facts,
    balanceFacts: null, // a deposit is never written by itself: no balance row is proposed here at all
    binding: bindingOf(account.mt5_account_number, login),
    stopReads: recorder === null ? null : { recorder: [...recorder], log: null, localOffsetMinutes: -now.getTimezoneOffset() },
    inScope: (day) => day >= account.opened_on,
    openedOn: account.opened_on,
    scopeCards: listLiveCardsFrom(db, account.id, account.opened_on),
  })
  if (!offered.ok) return NOTHING
  // A plan row is never ours to write, and a trade does not wait for one: here a trade recorded from a plan *row* is a
  // trade with no plan. Its own proposal from here on — the fingerprint below is taken of this one.
  const proposal = { ...offered, rows: offered.rows.map((row) => (row.plan !== null && 'row_ticket' in row.plan ? { ...row, plan: null } : row)) }

  const dealOf = new Map(snapshot.deals.map((deal) => [deal.ticket, deal]))
  const ofToday = (ticket: string): boolean => {
    const deal = dealOf.get(ticket)
    return deal !== undefined && brokerDayOfUnix(deal.broker_time_unix) === brokerDay
  }
  /**
   * Today's deals are written; **yesterday's are only said** (`data-integrity-reviewer`, 5L-B). A stop hit at broker
   * 23:59:57 and first read at 00:00:02 is yesterday's deal: it stays the day sync's to write, and R19 tells him so —
   * otherwise the one deal nobody was at the screen for would be the one nothing mentioned.
   */
  const ofTheDays = (ticket: string): boolean => {
    const deal = dealOf.get(ticket)
    return deal !== undefined && deal.broker_time_unix >= brokerMidnight(brokerDay) - DAY_SECONDS && deal.broker_time_unix < brokerMidnight(brokerDay) + DAY_SECONDS
  }
  const said = proposal.rows.filter((row) => kinds.has(row.kind) && ofTheDays(row.ticket))
  const mine = said.filter((row) => ofToday(row.ticket))

  // A row is written only with the rows it depends on: a result with its trade row.
  let ticked = mine.filter((row) => row.choice === 'write')
  for (let before = -1; before !== ticked.length;) {
    before = ticked.length
    const chosen = new Set(ticked.map((row) => row.ticket))
    ticked = ticked.filter((row) => dependsOn(row).every((ticket) => chosen.has(ticket)))
  }
  const chosen = new Set(ticked.map((row) => row.ticket))

  const tradedToday = new Set(snapshot.deals.filter((deal) => ofToday(deal.ticket)).map((deal) => deal.position_id))
  const stopped = proposal.stops.filter((row) => tradedToday.has(dealOf.get(row.ticket)?.position_id ?? -1)).map((row) => row.ticket)

  // A position whose card he removed is his own doing, results and all: nothing of it is said (D-324).
  const removed = new Set(facts.deletedTicketed.map((card) => card.mt5_ticket))
  const removedPositions = new Set(snapshot.deals.filter((deal) => removed.has(deal.ticket)).map((deal) => deal.position_id))
  const unrecorded = unrecordedOf([
    ...proposal.refused.filter((row) => ofTheDays(row.ticket)).map((row) => ({ ticket: row.ticket, reason: row.refusal.reason })),
    ...said.filter((row) => !chosen.has(row.ticket) && row.deleted === null).map((row) => ({ ticket: row.ticket, reason: ofToday(row.ticket) ? reasonOf(row) : 'earlier-day' })),
  ].filter((row) => !removedPositions.has(dealOf.get(row.ticket)?.position_id ?? -1)), dealOf)
  // A trade recorded before its plan was, and a live plan now holding its order's ticket: linked by this look (rule 1).
  const linkable = proposal.plan_links.some((link) => 'card_id' in link.plan)
  const closed = closeEnded ? proposal.closures.map((row) => row.ticket) : []
  if (ticked.length === 0 && stopped.length === 0 && !linkable && closed.length === 0) return { written: [], unrecorded }

  const fingerprint = daySyncFingerprint(proposal)
  const choices = { fingerprint, ticked: [...chosen], linked: [], with_plan: [], closed, stopped, not_adds: [] }
  const plan = planSync({ proposal, fingerprint }, choices, readSyncJournal(db, account, proposal), now, newId)
  // Its own proposal and its own tickets: a refusal here is a defect in this file, and is reported as one.
  if (!plan.ok) throw new Error(`automatic recording was refused its own plan: ${plan.error}`)
  // The default's `false` (item 28, D-1051) is not a choice: this writes the deals' kinds only (`kinds` above), none of
  // which takes a chart mark — a pending order's plan is written by the day sync he confirms, which asks his switch.
  return { written: applyDaySyncWrites(db, plan.writes, plan.at), unrecorded }
}

/** Why a row the proposal left unticked was not written — for the alert's evidence; the sentence does not branch on it. */
function reasonOf(row: SyncRow): string {
  return row.twin !== null ? 'typed-card' : 'trade-not-in-journal'
}

/** One alert per position, by its first row that was not written. Level 2: he is told on his phone too. */
function unrecordedOf(rows: readonly { readonly ticket: string; readonly reason: string }[], dealOf: ReadonlyMap<string, DealsSnapshot['deals'][number]>): Alert[] {
  const seen = new Set<number>()
  return rows.flatMap((row): Alert[] => {
    const deal = dealOf.get(row.ticket)
    if (deal === undefined || seen.has(deal.position_id)) return []
    seen.add(deal.position_id)
    return [{ rule: 'R19', level: 2, subject: positionSubject(deal.position_id), step: 0, measured: { symbol: deal.symbol, position: deal.position_id, reason: row.reason, ticket: row.ticket } }]
  })
}
