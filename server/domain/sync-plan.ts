import { getCardKind } from '../../shared/card-kinds/index.ts'
import type { CardKindId } from '../../shared/card-kinds/types.ts'
import type { PlanLinkRow } from '../../shared/day-sync/plan-links.ts'
import type { ClosureRow, DaySyncProposal, StopRow, SyncRow } from '../../shared/day-sync/proposal.ts'
import { legsAfter } from '../../shared/day-sync/renumber.ts'
import { CardSchema, type Card } from '../../shared/schemas/card.ts'
import { localDay, nowIsoWithOffset } from '../../shared/time.ts'
import type { SyncWrite } from '../repository/card-batch.ts'
import type { SyncJournal } from '../repository/sync-journal.ts'
import { balanceAtDayStart, currentBalance } from './balance.ts'
import { nextSortIndex } from './ordering.ts'
import { choiceRefusal, closedRefusal, offeredRefusal, planTwinRefusal } from './sync-refusals.ts'

/**
 * **A proposal and his choices as the writes of one transaction — the one place a sync's cards are built** (5L-B,
 * D-423; lifted out of `server/http/sync-apply.ts`, where it had been since 23A-2). Pure: the journal's facts come in
 * as data, the time and the ids are injected, and nothing here reads or writes.
 *
 * Three callers, one rule: the day sync, "sync what's missing", and the live guard's automatic recording
 * (`server/live/auto-record.ts`). Each reads the journal (`repository/sync-journal.ts`), calls this, and hands the
 * writes to `applyDaySyncWrites` — so a card written without a press is built exactly as one he confirmed.
 */

/** What a confirm asks for beside the fingerprint: tickets only — the rows are always the server's. */
export interface Choices {
  readonly fingerprint: string
  readonly ticked: readonly string[]
  readonly linked: readonly string[]
  readonly with_plan: readonly string[]
  readonly closed: readonly string[]
  readonly stopped: readonly string[]
  readonly not_adds: readonly string[]
}

export type SyncPlan =
  | { readonly ok: true; readonly writes: SyncWrite[]; readonly at: string }
  | { readonly ok: false; readonly status: 400 | 409; readonly error: string }

/**
 * Recomputed proposal in, his choices in — the writes, or why not. `fresh` is the caller's own read made for this
 * confirm; a fingerprint other than the one he saw is a 409 the caller answers with the new preview.
 */
export function planSync(
  fresh: { readonly proposal: DaySyncProposal | null; readonly fingerprint: string | null },
  choices: Choices,
  journal: SyncJournal,
  now: Date,
  newId: () => string,
): SyncPlan {
  if (fresh.proposal === null || !fresh.proposal.ok || fresh.fingerprint !== choices.fingerprint) {
    return { ok: false, status: 409, error: 'MetaTrader or the journal changed since the preview' }
  }
  const { rows, closures, stops, plan_links } = fresh.proposal
  const refusal = choiceRefusal(rows, choices.ticked, choices.linked) ?? planTwinRefusal(rows, choices) ?? closedRefusal(closures, choices.closed)
    ?? offeredRefusal('stop row', stops, choices.stopped) ?? offeredRefusal('row offered as an add', rows.filter((row) => row.add !== null), choices.not_adds)
  if (refusal !== null) return { ok: false, status: 400, error: refusal }

  const at = nowIsoWithOffset(now)
  const writes = [...writesFor(journal, rows, plan_links, choices, at, newId), ...closesFor(closures, choices.closed, newId), ...stopFillsFor(stops, choices.stopped)]
  return { ok: true, writes: withDenominators(journal, writes, localDay(now)), at }
}

/** Whether a kind freezes the balance its risk is measured against — read off the registry, as `balanceAtPlan` does. */
const carriesBalance = (kind: CardKindId): boolean => Object.hasOwn(getCardKind(kind).schema.shape, 'balance_at_plan_minor')

/**
 * The rows as writes, in the proposal's order — plans before the trades recorded from them, each plan's id
 * known before its trade is built: a new card's own, or the id of the card he typed that the plan row was
 * linked to. Every column the server owns is set here for a new card: **the day is the row's own** (the tab on the
 * day sync, §2; each fact's own on "sync what's missing", 23B-2), the sort index follows the last on that day, and
 * the balance is `withDenominators`'. Judgement stays empty: no body, no timeframe, no risk he asked for. A link
 * carries only what `link.fills` named — the five R-a columns, never a price or a time (D-323) — so a card he typed is
 * linked without a pyramid, which stays his to set in its form.
 *
 * **Last, the trades recorded before their plan was** (5L-B-fix): the empty plan link of the trade an order produced
 * is filled (`plan_links`) — with a plan row written or linked here, after every card of the write so the plan exists,
 * or with the live plan that already holds the ticket, which needs no tick: the ticket decided it.
 */
function writesFor(journal: SyncJournal, rows: readonly SyncRow[], planLinks: readonly PlanLinkRow[], choices: Choices, at: string, newId: () => string): SyncWrite[] {
  const ids = new Map<string, string>()
  const lastIndex = new Map(journal.lastSortIndex)
  const nextIndexOn = (day: string): number => {
    const next = nextSortIndex(lastIndex.get(day) ?? null)
    lastIndex.set(day, next)
    return next
  }
  const planId = (row: SyncRow): string | null => {
    if (row.plan === null) return choices.with_plan.includes(row.ticket) ? (row.plan_twin?.card_id ?? null) : null
    return 'card_id' in row.plan ? row.plan.card_id : (ids.get(row.plan.row_ticket) ?? null)
  }
  /** The trade a result settles: a live card's id, or the id its trade row got above — written, or his own card linked. */
  const settlesId = (row: SyncRow): string | null => {
    if (row.settles === null) return null
    if ('card_id' in row.settles) return row.settles.card_id
    return 'row_ticket' in row.settles ? (ids.get(row.settles.row_ticket) ?? null) : null
  }
  const legs = legsAfter(rows, choices.not_adds.filter((ticket) => choices.ticked.includes(ticket)))

  const cards = rows.flatMap((row): SyncWrite[] => {
    if (choices.linked.includes(row.ticket) && row.twin !== null && row.link !== null) {
      ids.set(row.ticket, row.twin.card_id)
      const plan = planId(row)
      const fills = choices.with_plan.includes(row.ticket) ? [...row.link.fills, 'from_plan_card_id' as const] : row.link.fills
      const values = Object.fromEntries(fills.flatMap((column) => {
        const value = column === 'from_plan_card_id' ? plan : row.columns[column]
        return value === null || value === undefined ? [] : [[column, value]]
      }))
      return [{ fill: { card_id: row.twin.card_id, values } }, ...closeOf(row, row.twin.card_id, newId)]
    }
    if (!choices.ticked.includes(row.ticket)) return []
    const id = newId()
    ids.set(row.ticket, id)
    return [{
      create: CardSchema.parse({
        ...row.columns,
        // His correction of the proposal: a row that is not an add begins a pyramid of its own, and the legs after it
        // close up (5L-B2, D-422).
        ...legs.get(row.ticket),
        id, account_id: journal.accountId, day: row.day, kind: row.kind, timeframe: null, body: '',
        // A result's net is the closing deal's (23B-1d); every other kind holds no money.
        profit_minor: row.columns.profit_minor ?? null, loss_minor: row.columns.loss_minor ?? null,
        // A placeholder where the kind carries one: `withDenominators` sets every such figure, over the whole write.
        risk_input_mode: null, risk_pct_bp: null, balance_at_plan_minor: carriesBalance(row.kind) ? journal.initialBalanceMinor : null,
        from_plan_card_id: planId(row), settles_card_id: settlesId(row),
        deleted_at: null, sort_index: nextIndexOn(row.day), created_at: at, updated_at: at,
      }),
    }, ...closeOf(row, id, newId)]
  })
  const late = planLinks.flatMap((link): SyncWrite[] => {
    const plan = 'card_id' in link.plan ? link.plan.card_id : ids.get(link.plan.row_ticket)
    return plan === undefined ? [] : [{ fill: { card_id: link.card.card_id, values: { from_plan_card_id: plan } } }]
  })
  return [...cards, ...late]
}

/** A plan row for an order already ended carries its closure: written right after the plan, in the same write (D-359). */
function closeOf(row: SyncRow, cardId: string, newId: () => string): SyncWrite[] {
  if (row.closure === null) return []
  return [{ close: { id: newId(), card_id: cardId, order_ticket: row.ticket, order_state: row.closure.state, broker_time: row.closure.broker_time, closed_at: row.closure.closed_at } }]
}

/** The closures he confirmed, onto the plans already in the journal — after every card of the write. */
function closesFor(closures: readonly ClosureRow[], closed: readonly string[], newId: () => string): SyncWrite[] {
  return closures.filter((row) => closed.includes(row.ticket)).map((row) => ({
    close: { id: newId(), card_id: row.plan.card_id, order_ticket: row.ticket, order_state: row.state, broker_time: row.broker_time, closed_at: row.closed_at },
  }))
}

/** The stop rows he confirmed, onto the cards already in the journal — last, after every card of the write (23C-2). */
function stopFillsFor(stops: readonly StopRow[], stopped: readonly string[]): SyncWrite[] {
  return stops.filter((row) => stopped.includes(row.ticket)).map((row) => ({ stops: { card_id: row.card.card_id, ticket: row.ticket, values: row.fills } }))
}

/**
 * **The balance each new card's risk is measured against** (owner's ruling, day 23B-3; D-345). A card the sync writes
 * onto a PAST day takes that day's starting balance — a trade of 10-06 synced on 10-08 risked what the account held
 * when 10-06 began, not what it held after 10-07's losses. **A card of today** takes the balance now as the same write
 * leaves it, itself left out: what a form save made right after the confirm would freeze (`data-integrity-reviewer`,
 * 23B-3).
 *
 * Both are taken over **the journal as it will stand once this write lands**: the cards already in it, each cost this
 * write fills onto a card he typed (a blank only — R-a), and every card this write creates. So "sync what's missing"
 * writing a 10-05 `#result` and a 10-06 `#trade` in one confirm starts the trade after the result. A kind that carries
 * no balance keeps its null.
 */
function withDenominators(journal: SyncJournal, writes: readonly SyncWrite[], today: string): SyncWrite[] {
  const creates = writes.flatMap((write) => ('create' in write ? [write.create] : []))
  if (!creates.some((card) => card.balance_at_plan_minor !== null)) return [...writes]

  const fills = new Map(writes.flatMap((write) => ('fill' in write ? [[write.fill.card_id, write.fill.values] as const] : [])))
  const after = [...journal.balanceCards.map((card) => withFilledBlanks(card, fills.get(card.id))), ...creates]

  return writes.map((write) => {
    if (!('create' in write) || write.create.balance_at_plan_minor === null) return write
    const card = write.create
    const balance_at_plan_minor = card.day < today
      ? balanceAtDayStart(journal.initialBalanceMinor, after, card.day)
      : currentBalance(journal.initialBalanceMinor, after.filter((one) => one.id !== card.id))
    return { create: { ...card, balance_at_plan_minor } }
  })
}

/** The card as a link fill leaves it: each value lands only in a column that is still blank, as `fillBlanks` writes it. */
function withFilledBlanks(card: Card, values: Readonly<Record<string, string | number>> | undefined): Card {
  if (values === undefined) return card
  const blanks = Object.entries(values).filter(([column]) => (card as Record<string, unknown>)[column] === null)
  return { ...card, ...Object.fromEntries(blanks) }
}
