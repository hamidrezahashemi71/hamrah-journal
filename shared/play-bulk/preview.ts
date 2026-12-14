import { namedAfterClose, type PlayBook } from '../plays/named-at.ts'
import type { BulkBlocked, BulkReason, BulkRow, BulkUnchanged, PlayBulkExpect, PlayBulkPreview } from '../schemas/play-bulk.ts'
import { PLAY_TAG_MAX } from '../schemas/play-tag.ts'
import { NO_SETUP_ID, type Setup } from '../schemas/setup.ts'
import { type BulkBook, type BulkGroup, type BulkMember, groupsOf, moveOf, playOf } from './groups.ts'
import { type MayHoldOrder, type PastedCard, refuseGroup, refusePasted } from './refusal.ts'

/**
 * **What the bulk change would do, card by card, before he confirms it** (SETUP-BULK-1, D-1189) — pure: the repository reads the
 * facts, this says the preview, and the write rebuilds it from the same facts and compares (`sameExpect`).
 *
 * **Every card is named**: what he pasted with its pair beneath it, what came along beyond that (`pulled`, with what brought
 * it), what stays and why, what reads the play already. Nothing is moved that is not in one of the first two lists.
 */
export interface BulkFacts {
  readonly refs: readonly string[]
  readonly accountId: string
  /** The play he pressed; null before he has. */
  readonly target: Pick<Setup, 'id' | 'retired_at' | 'created_at'> | null
  readonly pasted: ReadonlyMap<string, PastedCard>
  readonly book: BulkBook
  readonly twin: boolean
  readonly sim: boolean
  /** The target's name is on no plays list this account keeps (`setupOutside`). */
  readonly offList: boolean
  readonly mayHoldOrder: MayHoldOrder
  /** What «پلی پس از بستن» is judged by, as the journal stands (D-1187). */
  readonly plays: PlayBook
}

type Shown = Omit<PlayBulkPreview, 'account' | 'last'>

const rowOf = (book: BulkBook, { card, why }: BulkMember): BulkRow => ({
  card_id: card.id, ref: card.ref, kind: card.kind, day: card.day, occurred_at: card.occurred_at, symbol: card.symbol, direction: card.direction,
  from: playOf(book, card), why,
})

interface Judged {
  readonly moving: readonly BulkMember[]
  readonly already: readonly BulkMember[]
  readonly refused: readonly (readonly [BulkMember, BulkReason])[]
}

/**
 * One group: nothing in it would change — it reads the play already, and nothing else is asked of it; it may not move — each
 * card with its reason; or it moves, and the cards of it that read the play already stay as they are.
 */
function judge(group: BulkGroup, target: string, facts: BulkFacts): Judged {
  const live = group.filter((member) => !member.card.binned)
  const changes = (member: BulkMember): boolean => moveOf(facts.book, member.card, target).changes
  const already = live.filter((member) => !changes(member))
  if (already.length === live.length) return { moving: [], already, refused: [] }
  const reasons = refuseGroup(group, { book: facts.book, target, twin: facts.twin, mayHoldOrder: facts.mayHoldOrder })
  if (reasons === null) return { moving: live.filter(changes), already, refused: [] }
  return { moving: [], already: [], refused: live.flatMap((member) => { const reason = reasons.get(member.card.id); return reason === undefined ? [] : [[member, reason] as const] }) }
}

const NOTHING: Omit<Shown, 'read' | 'found' | 'blocked'> = {
  changing: [], pulled: [], unchanged: [], already: [], counts: { cards: 0, trades: 0, plans: 0 }, expect: { setup_id: null, written: [], changing: [] },
  after_close: 0, older: null, off_list: false,
}

export function bulkPreviewOf(facts: BulkFacts): Shown {
  const { book, target } = facts
  const refusals = facts.refs.map((ref) => ({ ref, card: facts.pasted.get(ref), reason: refusePasted(facts.pasted.get(ref), facts.accountId) }))
  const base = { read: facts.refs.length, found: refusals.filter((one) => one.card !== undefined).length }
  const blocked = (by: BulkBlocked): Shown => ({ ...NOTHING, ...base, blocked: by })
  if (facts.sim) return blocked('SIM')
  if (target !== null && target.retired_at !== null) return blocked('RETIRED')

  const stays: readonly BulkUnchanged[] = refusals.flatMap(({ ref, reason }) => (reason === null ? [] : [{ ref, reason, row: null }]))
  if (target === null) return { ...NOTHING, ...base, blocked: null, unchanged: [...stays] }

  const groups = groupsOf(book, refusals.flatMap(({ card, reason }) => (card === undefined || reason !== null ? [] : [card.card_id])))
  const judged = groups.map((group) => judge(group, target.id, facts))
  const moving = judged.flatMap((one) => one.moving)
  if (moving.length > PLAY_TAG_MAX) return blocked('TOO_MANY')

  const row = (member: BulkMember): BulkRow => rowOf(book, member)
  const beyond = (member: BulkMember): boolean => member.why !== null && !member.beside
  const trades = moving.filter((member) => member.card.trade).length
  const older = target.id === NO_SETUP_ID ? 0 : moving.filter((member) => Date.parse(member.card.occurred_at) < Date.parse(target.created_at)).length
  const expect = expectOf(book, moving, target.id)
  return {
    ...base,
    blocked: null,
    changing: judged.map((one) => one.moving.filter((member) => !beyond(member)).map((member) => ({ ...row(member), why: null }))).filter((rows) => rows.length > 0),
    pulled: moving.filter(beyond).map(row),
    unchanged: [...stays, ...judged.flatMap((one) => one.refused.map(([member, reason]) => ({ ref: member.card.ref, reason, row: row(member) })))],
    already: judged.flatMap((one) => one.already.map(row)),
    counts: { cards: moving.length, trades, plans: moving.length - trades },
    expect,
    after_close: afterCloseOf(facts.plays, expect, target.id),
    older: older === 0 ? null : { made_at: target.created_at, cards: older },
    off_list: facts.offList && moving.length > 0,
  }
}

function expectOf(book: BulkBook, moving: readonly BulkMember[], target: string): PlayBulkExpect {
  const written = moving.filter((member) => moveOf(book, member.card, target).written)
  return { setup_id: target, written: written.map(({ card }) => ({ card_id: card.id, setup_id: card.setup_id })), changing: moving.map(({ card }) => card.id) }
}

/**
 * **How many of the moved trades would read «پلی پس از بستن»** — D-1187's own rule asked of the cards as they would be. The
 * histories stay as they are: a change written now is later than every close, and the rule reads only what was said by then.
 */
function afterCloseOf(plays: PlayBook, expect: PlayBulkExpect, target: string): number {
  const written = new Set(expect.written.map((one) => one.card_id))
  const marked = namedAfterClose({ ...plays, cards: plays.cards.map((card) => (written.has(card.id) ? { ...card, setup_id: target } : card)) })
  return expect.changing.filter((id) => marked.has(id)).length
}

/** Whether a write finds exactly what the preview he confirmed said: the same play, the same cards written over the same plays, the same cards changing. */
export function sameExpect(said: PlayBulkExpect, found: PlayBulkExpect): boolean {
  const written = (expect: PlayBulkExpect): string => JSON.stringify(expect.written.map((one) => [one.card_id, one.setup_id] as const).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
  const changing = (expect: PlayBulkExpect): string => JSON.stringify([...expect.changing].sort())
  return said.setup_id === found.setup_id && written(said) === written(found) && changing(said) === changing(found)
}
