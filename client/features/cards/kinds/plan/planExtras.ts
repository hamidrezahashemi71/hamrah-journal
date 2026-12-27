import type { Card } from '../../../../../shared/schemas/card.ts'
import type { ScenarioMember } from '../../../../../shared/schemas/scenario.ts'
import { EntryTypeSchema } from '../../../../../shared/schemas/entry-type.ts'
import { NO_SETUP_ID, SetupIdSchema } from '../../../../../shared/schemas/setup.ts'
import { alternativeShown } from '../../../../../shared/scenarios/standing.ts'
import { clockTime } from '../../time.ts'
import { shortDayLabel } from '../../../journal/month.ts'
import type { CardSeed } from '../types.ts'

/**
 * **What a plan holds beyond its position, as the form holds it** (PLAN-1, 0030): the setup he means to take it with,
 * his name for the scenario, the plan it is an alternative to, and the analysis it was drawn from. Pure.
 *
 * Held as what he picked — `''` is "none" — so a draft keeps it (UX rule 4). Three of the four are columns of the
 * card and ride its save; **the alternative is not a column**: which group a plan is in is the scenario route's to
 * write, after the card exists, because joining one may write the other plan too (`scenario-group.ts`).
 */
export interface PlanExtras {
  readonly setup: string
  readonly label: string
  /** The id of a plan this one is an alternative to, or `''` for a plan that stands alone. */
  readonly alternativeTo: string
  readonly analysis: string
  /** How he means to get in (GREEN-3 A, 0043), or `''` for none said. A column, riding the card's save. */
  readonly entryType: string
}

type ExtraColumns = Pick<Card, 'setup_id' | 'scenario_label' | 'analysis_card_id' | 'entry_type'>

/**
 * What the boxes open with: the saved card, else a seed, else nothing. A NEW plan made from the calculator is offered
 * the plan the calculation before it was saved as (`suggested`) — a starting value he can clear, never a write.
 */
export function openingExtras(
  card: Card | undefined,
  seed: CardSeed | undefined,
  members: readonly ScenarioMember[],
  suggested: string | null,
): PlanExtras {
  const opening = card ?? seed
  return {
    // A new plan opens on «Main» unless its seed names a play (HOUG-1 item 8, his ruling of 2026-11-19; D-1026, reversing
    // D-992's "no chip pressed for him"); a card opens on its own — blank stays blank, and asks.
    setup: card !== undefined ? (card.setup_id ?? '') : (seed?.setup_id ?? NO_SETUP_ID),
    label: opening?.scenario_label ?? '',
    // A plan from outside text is never offered one: it did not come from the calculator, and its row could not show it (D-1271).
    alternativeTo: card === undefined ? (seed?.outside === undefined ? (suggested ?? '') : '') : alternativeShown(members, card.id),
    analysis: opening?.analysis_card_id ?? '',
    entryType: opening?.entry_type ?? '',
  }
}

/** The four columns as the card stores them: nothing picked is null, and a name of only spaces is no name. */
export function extraColumns(state: PlanExtras): ExtraColumns {
  const setup = SetupIdSchema.safeParse(state.setup)
  const label = state.label.trim()
  return {
    setup_id: setup.success ? setup.data : null,
    scenario_label: label === '' ? null : label,
    analysis_card_id: state.analysis === '' ? null : state.analysis,
    entry_type: EntryTypeSchema.safeParse(state.entryType).data ?? null,
  }
}

/**
 * **A plan saves only with a play pressed** (PLAY-1A; the owner's ruling Q4, 2026-11-13; D-992): a play, or «بدون پلی» —
 * never blank. The one field that blocks this form's save — a narrowing, for this field on this form, of "every one is
 * advisory, none blocks a save" (SPEC §2). The form's rule, not the server's: a plan the sync or a restore writes, every
 * plan before 0070, and every `#trade` are as they were. A prep-born plan opens with the day's play already pressed.
 */
export const playMissing = (state: PlanExtras): boolean => !SetupIdSchema.safeParse(state.setup).success

/**
 * **Whether the save must also tell the scenario route** — only when what the box says differs from what is stored:
 * a new plan with an alternative chosen, or an existing one whose alternative he changed or cleared. `null` is "stand
 * alone again"; `undefined` is "nothing to say", so an ordinary edit of a grouped plan makes no second request.
 */
export function alternativeToSend(state: PlanExtras, stored: string): string | null | undefined {
  if (state.alternativeTo === stored) return undefined
  return state.alternativeTo === '' ? null : state.alternativeTo
}

const DRAFT_KEYS = { setup: 'planSetup', label: 'scenarioLabel', alternativeTo: 'alternativeTo', analysis: 'analysis', entryType: 'entryType' } as const

/** The five as a draft's strings — under keys of their own, so they cannot collide with a position's or a review's. */
export function extrasDraft(state: PlanExtras): Record<string, string> {
  return { [DRAFT_KEYS.setup]: state.setup, [DRAFT_KEYS.label]: state.label, [DRAFT_KEYS.alternativeTo]: state.alternativeTo, [DRAFT_KEYS.analysis]: state.analysis, [DRAFT_KEYS.entryType]: state.entryType }
}

/** A draft's strings back as the five. A draft from before 0030 (or 0043) holds none of them, and gives the blanks. */
export function extrasFromDraft(values: Readonly<Record<string, string | undefined>>): PlanExtras {
  return {
    setup: values[DRAFT_KEYS.setup] ?? '',
    label: values[DRAFT_KEYS.label] ?? '',
    alternativeTo: values[DRAFT_KEYS.alternativeTo] ?? '',
    analysis: values[DRAFT_KEYS.analysis] ?? '',
    entryType: values[DRAFT_KEYS.entryType] ?? '',
  }
}

/** A choice of the two selects: a card's id, and how he reads it. */
export interface CardChoice {
  readonly id: string
  readonly name: string
}

type Named = Pick<Card, 'id' | 'day' | 'occurred_at'> & { readonly label: string | null; readonly symbol?: string | null }

/**
 * A plan or an analysis as an option reads: his own name for it when it has one, then its symbol, then when — the day
 * only when it is not the day the form is on. The kind by its name (UX-11 item 5); the figures stay Latin (D-159).
 */
export function choiceName(card: Named, kindName: string, day: string): string {
  return [card.label ?? kindName, card.symbol ?? null, planWhen(card, day)].filter((part) => part !== null && part !== '').join(' · ')
}

/** When a card was: its clock time, with its short day before it when it is not of `day` — «پنل پلن‌ها»'s first word too (PANEL-2). */
export function planWhen(card: Pick<Card, 'day' | 'occurred_at'>, day: string): string {
  return card.day === day ? clockTime(card.occurred_at) : `${shortDayLabel(card.day)} ${clockTime(card.occurred_at)}`
}

/**
 * **The plans this one may be an alternative to**: the account's open plans, and the plans already in its group even
 * when they are no longer open — so opening the form of a plan whose alternative was filled still shows that
 * alternative, and saving does not drop the group. Never itself.
 */
export function alternativeChoices(
  self: string | undefined,
  openPlans: readonly Card[],
  members: readonly ScenarioMember[],
  kindName: string,
  day: string,
): CardChoice[] {
  const own = self === undefined ? undefined : members.find((member) => member.id === self)
  const siblings = own === undefined ? [] : members.filter((member) => member.group_id === own.group_id && member.id !== self)
  const open = openPlans.filter((plan) => plan.id !== self).map((plan) => ({ id: plan.id, name: choiceName({ ...plan, label: plan.scenario_label }, kindName, day) }))
  const closed = siblings.filter((member) => !open.some((one) => one.id === member.id)).map((member) => ({ id: member.id, name: choiceName(member, kindName, day) }))
  return [...open, ...closed]
}
