import { brokerStampIso } from '../../shared/broker-clock.ts'
import { areHalves } from '../../shared/executor/order-pairs.ts'
import { DEFINITE_REFUSALS, isNotPlaced } from '../../shared/executor/plan-orders.ts'
import { commentOf, followedEndOf, isDoubt, settleVerdictOf, type FoundShape, type SettleRead, type SettleRequest } from '../../shared/executor/settle.ts'
import { TURN_UP_WORDS, turnUpNoticeOf } from '../../shared/executor/turn-up-notice.ts'
import type { Account } from '../../shared/schemas/account.ts'
import { DOUBT_REFUSALS, isLive, type ExecutorOrder, type ExecutorStatus } from '../../shared/schemas/executor-order.ts'
import type { JudgedDay } from '../live/judged-day.ts'
import { listAccounts } from '../repository/accounts.ts'
import { getCard } from '../repository/cards.ts'
import { listOrdersOfPlan } from '../repository/executor-orders.ts'
import { followEnd, listSettleRows, overturn, settleFound, settleNotPlaced } from '../repository/executor-settles.ts'
import { freshJudged } from './day-facts.ts'
import { createDueReads } from './due-reads.ts'
import type { ExecutorDeps } from './service.ts'
import { settleFactsOf, settleReadOf, settleRequestOf } from './settle-facts.ts'

/**
 * **The journal settles a send MetaTrader answered unclearly, by itself — the pass's step after the answers** (EXEC-SENT-1,
 * D-1104; his ruling of 2026-11-25 14:37, his answers of 15:48). Over each account the guard has freshly judged, from that
 * judging's own deals read and nothing else — it writes ledger rows, never a file, and reaches no MetaTrader:
 *
 * 1. **A doubt** → `settleVerdictOf`: its marked order in the read, and the row becomes what MetaTrader shows; or "not
 *    placed", a minute on, when a whole read taken while connected shows neither its mark nor a fill of its numbers.
 * 2. **A row settled not placed**, his or the journal's → its mark in a later read turns it over: found, by the journal,
 *    both decisions kept, and one desktop window when the order is in MetaTrader now (PLACED or FILLED).
 * 3. **An adopted order** (PLACED, with a doubt behind it) → followed to its end by its ticket: the EA does not track it.
 * 4. **The reads all this needs are asked for** (`due-reads.ts`) — after the verdicts, so a row settled by this very read
 *    asks for none.
 *
 * Each row in its own try: one that throws is reported and the rest go on — **once per failure, not every tick** (N5: a
 * clock stepped back makes the decision's own CHECK refuse it, and rolls its swap back, until it catches up). No timer.
 * **S7 never waits for this pass** (data-integrity-reviewer B1): it judges the read itself (`ownOrdersOfJudged`).
 */
interface SettleDeps extends ExecutorDeps {
  readonly report: (cause: unknown) => void
  /** The chart follows a found order as it follows an answer (`pass.ts`, UX-11 item 2). */
  readonly follow: (order: ExecutorOrder, status: ExecutorStatus) => void
}

/** Runs the work, reporting what it throws — once for each failure, never again while it is the same one. */
type Once = (key: string, work: () => void) => void

interface Look {
  readonly judged: JudgedDay
  readonly read: SettleRead
  readonly instant: Date
}

/**
 * **One window when an order recorded as not placed is in MetaTrader after all** — once: only the overturn's own swap calls
 * it. No mute, as a refused cancel's (D-1090): it is about an order, or a position, he may not know he has. An order that
 * had already ended unfilled when it turned up is in MetaTrader no more: its line says so, and no window is drawn. **Two of
 * the plan** — another live in the ledger, or another of its sends still a doubt whose order this very read holds (rows are
 * judged oldest first: the resend's is adopted a moment after — data-integrity-reviewer's m2). Its own other half is no second
 * order: a two-target plan has two in MetaTrader (D-1238).
 */
function announce(deps: ExecutorDeps, row: ExecutorOrder, found: FoundShape & { readonly ticket: string }, { judged, read }: Look): void {
  if (deps.notice === undefined || (found.status !== 'PLACED' && found.status !== 'FILLED')) return
  const planId = row.plan_card_id
  const held = (one: ExecutorOrder): boolean => (read.orders?.orders ?? []).some((order) => order.comment === commentOf(one.id) && (order.done_unix === null || order.position_id !== null))
  const anotherLive = planId !== null && listOrdersOfPlan(deps.db, planId).some((one) => one.id !== row.id && !areHalves(one, row) && (isLive(one.status) || (isDoubt(one) && held(one))))
  const { lines, quiet } = turnUpNoticeOf(
    { ticket: found.ticket, plan: planId === null ? null : (getCard(deps.db, planId)?.ref ?? null), anotherLive, atBroker: brokerStampIso(judged.facts.brokerNowUnix) },
    TURN_UP_WORDS[deps.notice.language()],
  )
  deps.notice.say({ lines, quiet, mark: 'danger', stay: 'until-closed' })
}

/** One row against the read — at most one write, onto exactly the state it was judged on; a swap that changes nothing ends it. */
function settleRow(deps: SettleDeps, row: ExecutorOrder, look: Look, once: Once): void {
  const { read, instant } = look
  const on = { id: row.id, n: row.last_ack_n, at: instant.toISOString(), readAt: new Date(read.atMs).toISOString() }
  if (row.status === 'PLACED') {
    const end = followedEndOf(row, read)
    if (end === null || row.order_ticket === null || !followEnd(deps.db, { ...on, ...end, ticket: row.order_ticket })) return
    deps.follow(row, end.status)
    return
  }
  // The request is V9's belt and nothing else: one that cannot be read is reported and leaves nothing "not placed" — and
  // never keeps an order MetaTrader shows from being found (data-integrity-reviewer's m3).
  let request: SettleRequest | null = null
  if (isDoubt(row)) once(`request|${row.id}`, () => { request = settleRequestOf(deps, row) })
  const verdict = settleVerdictOf(row, read, settleFactsOf(deps, row, read, instant, request))
  if (isNotPlaced(row)) {
    if (verdict.verdict !== 'found' || row.settled_by === null || row.settled_at === null) return
    if (!overturn(deps.db, { ...on, ...verdict, was: { by: row.settled_by, at: row.settled_at } })) return
    deps.follow(row, verdict.status)
    announce(deps, row, verdict, look)
    return
  }
  const from = DOUBT_REFUSALS.find((one) => one === row.refusal)
  if (from === undefined) return
  const doubt = { ...on, from, by: 'JOURNAL', definite: DEFINITE_REFUSALS } as const
  if (verdict.verdict === 'not-placed') settleNotPlaced(deps.db, doubt)
  if (verdict.verdict === 'found' && settleFound(deps.db, { ...doubt, ...verdict })) deps.follow(row, verdict.status)
}

/** The step itself, as the pass calls it each tick — its memory (what it asked for, what it reported) is its own. */
export function createSettlePass(deps: SettleDeps): (instant: Date) => void {
  const due = deps.due ?? createDueReads()
  const failing = new Map<string, string>()
  const once: Once = (key, work) => {
    try {
      work()
      failing.delete(key)
    } catch (cause: unknown) {
      const said = cause instanceof Error ? cause.message : String(cause)
      if (failing.get(key) === said) return
      failing.set(key, said)
      deps.report(cause)
    }
  }

  function settleAccount(account: Account, instant: Date): void {
    const rows = listSettleRows(deps.db, account.id, DEFINITE_REFUSALS)
    if (rows.length === 0) return
    const judged = freshJudged(deps, account.id, instant)
    const read = settleReadOf(judged)
    if (judged !== null && read !== null) for (const row of rows) once(row.id, () => { settleRow(deps, row, { judged, read, instant }, once) })
    // Only rows of the login MetaTrader would be read on now: a read of another account's can settle none of them.
    due.look(account.id, listSettleRows(deps.db, account.id, DEFINITE_REFUSALS).filter((row) => row.login === account.mt5_account_number), instant.getTime())
  }

  return (instant) => {
    once('accounts', () => {
      for (const account of listAccounts(deps.db)) once(`account|${account.id}`, () => { settleAccount(account, instant) })
    })
  }
}
