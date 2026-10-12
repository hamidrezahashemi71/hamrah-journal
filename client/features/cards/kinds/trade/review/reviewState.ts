import { MISTAKE_IDS } from '../../../../../../shared/mistakes/index.ts'
import type { Card } from '../../../../../../shared/schemas/card.ts'
import type { Setup } from '../../../../../../shared/schemas/setup.ts'
import {
  ChecklistAnswerSchema, mistakeTagsOf, PlanAdherenceSchema, SetupIdSchema, type ChecklistAnswers,
} from '../../../../../../shared/schemas/trade-review.ts'
import { checklistOf, effectiveSetup } from '../../../../../../shared/setups/index.ts'

/**
 * **A trade's review as the form holds it, and what it becomes on the card** (session 6). Pure.
 *
 * Held as what he picked — `''` is "not answered", never "no" — so a draft keeps it (UX rule 4). **Answers to a
 * checklist stay in the form when he changes the setup**: only the ones the chosen setup has are shown and saved, and
 * choosing the first setup again brings them back. Nothing he picked is dropped by a select he is still deciding on.
 */
export interface ReviewState {
  readonly setup: string
  /** Item id → `'YES'` | `'NO'`; an item with no key is not answered. */
  readonly answers: Readonly<Record<string, string>>
  readonly adherence: string
  readonly mistakes: readonly string[]
}

type ReviewColumns = Pick<Card, 'setup_id' | 'checklist_answers' | 'plan_adherence' | 'mistake_tags'>

export const NO_REVIEW: ReviewState = { setup: '', answers: {}, adherence: '', mistakes: [] }

export function openingReview(card: Partial<ReviewColumns> | undefined): ReviewState {
  return {
    setup: card?.setup_id ?? '',
    answers: card?.checklist_answers ?? {},
    adherence: card?.plan_adherence ?? '',
    mistakes: card?.mistake_tags ?? [],
  }
}

/**
 * The four columns as the card stores them: nothing answered is null, and only the chosen setup's items are kept.
 * `setups` is the Settings list (0029): which items a setup has is a row's to say, no longer a constant's.
 */
export function reviewColumns(state: ReviewState, setups: readonly Setup[]): ReviewColumns {
  const setup = SetupIdSchema.safeParse(state.setup)
  const setup_id = setup.success ? setup.data : null
  const answers: ChecklistAnswers = {}
  for (const item of checklistOf(setups, setup_id)) {
    const answer = ChecklistAnswerSchema.safeParse(state.answers[item])
    if (answer.success) answers[item] = answer.data
  }
  const adherence = PlanAdherenceSchema.safeParse(state.adherence)
  return {
    setup_id,
    checklist_answers: Object.keys(answers).length === 0 ? null : answers,
    plan_adherence: adherence.success ? adherence.data : null,
    mistake_tags: mistakeTagsOf(state.mistakes),
  }
}

export function withAnswer(state: ReviewState, item: string, answer: string): ReviewState {
  const answers = Object.fromEntries(Object.entries(state.answers).filter(([key]) => key !== item))
  return { ...state, answers: answer === '' ? answers : { ...answers, [item]: answer } }
}

export function withMistake(state: ReviewState, mistake: string, on: boolean): ReviewState {
  const others = state.mistakes.filter((one) => one !== mistake)
  return { ...state, mistakes: MISTAKE_IDS.filter((id) => (on && id === mistake) || others.includes(id)) }
}

/** The review as a draft's strings. The two lists are JSON, because a draft holds text and nothing else. */
export function reviewDraft(state: ReviewState): Record<string, string> {
  return { setup: state.setup, answers: JSON.stringify(state.answers), adherence: state.adherence, mistakes: JSON.stringify(state.mistakes) }
}

/** A draft's strings back as the review. A draft that will not read gives nothing for that part — never a throw. */
export function reviewFromDraft(values: Readonly<Record<string, string | undefined>>): ReviewState {
  const read = (text: string | undefined): unknown => {
    try {
      return text === undefined ? null : (JSON.parse(text) as unknown)
    } catch {
      return null
    }
  }
  const answers = read(values.answers)
  const mistakes = read(values.mistakes)
  return {
    setup: values.setup ?? '',
    answers: typeof answers === 'object' && answers !== null && !Array.isArray(answers)
      ? Object.fromEntries(Object.entries(answers).filter((entry): entry is [string, string] => typeof entry[1] === 'string'))
      : {},
    adherence: values.adherence ?? '',
    mistakes: Array.isArray(mistakes) ? mistakes.filter((one): one is string => typeof one === 'string') : [],
  }
}

/**
 * **The setup a trade counts under**: its own, or — for a leg that names none — the one its pyramid's first leg names
 * (`effectiveSetup`). The first leg is the card of the day whose ticket is the pyramid's id; one filed on another day
 * is not read here, and the leg then shows as not tagged.
 */
export function setupShown(
  card: Pick<Card, 'id' | 'pyramid_id'> | undefined,
  own: string | null,
  pyramid: string | null,
  dayCards: readonly Pick<Card, 'id' | 'mt5_ticket' | 'setup_id'>[],
): ReturnType<typeof effectiveSetup> {
  const first = pyramid === null ? undefined : dayCards.find((one) => one.mt5_ticket === pyramid && one.id !== card?.id)
  return effectiveSetup(own, first?.setup_id ?? null)
}
