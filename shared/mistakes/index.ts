import type { RuleId } from '../live-guard/facts.ts'

/**
 * **The mistake-tag registry — the only list of mistakes there is** (session 6, D-450; owner's ruling, 2026-10-11: a
 * code registry he extends by asking, no table). Adding one is an entry here plus its words; never a migration.
 *
 * `proposedBy` is the live-guard rule that already **measured** the fact on a position (owner's brief, item 4). Where
 * that rule alerted on the position behind a `#trade`, the tag is offered on the card in one click — and never applied
 * by anything but his click. Two of the six are looser than their tag, and are kept because he listed them:
 * R4 judges every open position of a symbol and direction together, and R10 fires when the earlier leg's stop is not
 * at break-even — which is not strictly "a loser". A tag with no rule is never proposed.
 *
 * An id is never reused or renamed once a card may hold it.
 *
 * **SMB7-A (D-927)**: `suspectedBy` is `proposedBy`'s twin for what the journal itself reads off a closed #trade's stored
 * facts (`./suspects/`) — offered in one press, never applied without it. `core` marks a tag that names one of Jeff
 * Holden's seven mistakes (`reviews/MENTOR_NOTES_SMB_7mistakes.md`): #3 chasing, and #6's two halves — an exit before
 * the move and a stop moved away — which the day's side column surfaces whenever a trade carries one. The owner's
 * plan-mode ruling R1: these three ids already said the brief's CHASED_ENTRY, EARLY_EXIT and HELD_LOSER, so none was
 * added.
 */
export const SUSPECT_RULES = ['CHASE', 'EARLY_EXIT', 'STOP_WIDENED'] as const
export type SuspectRule = (typeof SUSPECT_RULES)[number]

export interface MistakeDefinition {
  readonly id: string
  readonly proposedBy: RuleId | null
  readonly suspectedBy: SuspectRule | null
  readonly core: boolean
}

export const MISTAKES = [
  { id: 'ENTERED_EARLY', proposedBy: null, suspectedBy: null, core: false },
  { id: 'CHASED', proposedBy: null, suspectedBy: 'CHASE', core: true },
  { id: 'NO_STOP', proposedBy: 'R3', suspectedBy: null, core: false },
  { id: 'MOVED_STOP', proposedBy: 'R16', suspectedBy: 'STOP_WIDENED', core: true },
  { id: 'EXITED_EARLY', proposedBy: null, suspectedBy: 'EARLY_EXIT', core: true },
  { id: 'IGNORED_EXIT_PLAN', proposedBy: null, suspectedBy: null, core: false },
  { id: 'OVERSIZED', proposedBy: 'R4', suspectedBy: null, core: false },
  { id: 'REVENGE', proposedBy: 'R5', suspectedBy: null, core: false },
  { id: 'OUTSIDE_HOURS', proposedBy: 'R7', suspectedBy: null, core: false },
  { id: 'IGNORED_NEWS', proposedBy: null, suspectedBy: null, core: false },
  { id: 'ADDED_TO_LOSER', proposedBy: 'R10', suspectedBy: null, core: false },
  // RES-1 item 1, entered by STATS-1A (owner's ruling R3, 2026-11-02; D-901): «چاله کندن» — counting money that does not
  // exist yet (CHARTER_GOAL_G-RES §2). No rule measures it, so it is never proposed.
  { id: 'PRE_SPEND', proposedBy: null, suspectedBy: null, core: false },
] as const satisfies readonly MistakeDefinition[]

export type MistakeId = (typeof MISTAKES)[number]['id']

export const MISTAKE_IDS = MISTAKES.map((mistake) => mistake.id) as [MistakeId, ...MistakeId[]]

/** One tag a rule's alert offers on one card. Derived on every read and stored nowhere (as D-432's plan proposal). */
export interface MistakeProposal {
  readonly card_id: string
  readonly mistake: MistakeId
  readonly rule: RuleId
}

/**
 * **Which tags the guard's alerts offer on which cards.** Pure: the cards' own position tickets and the alerts that
 * named them come in as data.
 *
 * An alert's subject is one position (`POSITION:n`) or, for a rule that judges a group, their bare numbers joined by
 * `+` (R4). A card is matched by the position it holds and by nothing else — a card he typed, with no position, is
 * never offered one. A tag the card already carries is not offered again.
 */
export function mistakeProposals(
  cards: readonly { readonly id: string; readonly mt5_position_ticket: string | null; readonly mistake_tags: readonly string[] | null }[],
  alerts: readonly { readonly rule: string; readonly subject: string }[],
): MistakeProposal[] {
  return cards.flatMap((card) => {
    const position = card.mt5_position_ticket
    if (position === null) return []
    const number = position.slice(position.indexOf(':') + 1)
    const fired = new Set(alerts.filter((alert) => alert.subject === position || alert.subject.split('+').includes(number)).map((alert) => alert.rule))
    return MISTAKES.flatMap((mistake) =>
      mistake.proposedBy !== null && fired.has(mistake.proposedBy) && !(card.mistake_tags ?? []).includes(mistake.id)
        ? [{ card_id: card.id, mistake: mistake.id, rule: mistake.proposedBy }]
        : [],
    )
  })
}
