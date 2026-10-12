import { SetupInputSchema, type Setup, type SetupInput } from '../../../../shared/schemas/setup.ts'

/**
 * **A setup as the form holds it, and what it sends** (SET-1) — pure, so adding, removing and reordering checklist
 * items is a tested function and not a habit of the component.
 *
 * Held as typed: nothing is trimmed or dropped until it is sent, so a save that fails keeps every character he typed
 * (UX rule 4). An item carries the id its row has — and none while it is new: the server gives a new item the next
 * free id (`shared/setups/edit.ts`), and an item carried into a new version keeps its own.
 */
export interface FormItem {
  /** For React only: stable while the form is open, whatever is moved or removed around it. */
  readonly key: number
  readonly item_id: string | undefined
  readonly wording: string
}

export interface SetupFormState {
  readonly name: string
  readonly version: string
  readonly description: string
  readonly ownExitPlan: boolean
  readonly items: readonly FormItem[]
  readonly nextKey: number
}

/** The form for a new setup, or for one that exists — exactly what its row holds. */
export function openingForm(setup: Pick<Setup, 'name' | 'version' | 'description' | 'own_exit_plan' | 'checklist'> | null): SetupFormState {
  const items = (setup?.checklist ?? []).map((item, key) => ({ key, item_id: item.item_id, wording: item.wording }))
  return {
    name: setup?.name ?? '',
    version: setup?.version ?? '',
    description: setup?.description ?? '',
    ownExitPlan: setup?.own_exit_plan === 1,
    items,
    nextKey: items.length,
  }
}

export function addItem(state: SetupFormState): SetupFormState {
  return { ...state, items: [...state.items, { key: state.nextKey, item_id: undefined, wording: '' }], nextKey: state.nextKey + 1 }
}

export function removeItem(state: SetupFormState, key: number): SetupFormState {
  return { ...state, items: state.items.filter((item) => item.key !== key) }
}

export function typeItem(state: SetupFormState, key: number, wording: string): SetupFormState {
  return { ...state, items: state.items.map((item) => (item.key === key ? { ...item, wording } : item)) }
}

/** One place up (`-1`) or down (`1`). The first cannot go up and the last cannot go down: the list is as it was. */
export function moveItem(state: SetupFormState, key: number, by: -1 | 1): SetupFormState {
  const from = state.items.findIndex((item) => item.key === key)
  const to = from + by
  if (from < 0 || to < 0 || to >= state.items.length) return state
  const items = [...state.items]
  const [moved] = items.splice(from, 1)
  if (moved === undefined) return state
  items.splice(to, 0, moved)
  return { ...state, items }
}

/**
 * What the form sends: every box trimmed, and **a checklist line left empty is no item** — he pressed "add" and typed
 * nothing — rather than a refusal about a line he can see is blank.
 */
export function formInput(state: SetupFormState): SetupInput {
  return {
    name: state.name.trim(),
    version: state.version.trim(),
    description: state.description.trim(),
    own_exit_plan: state.ownExitPlan ? 1 : 0,
    checklist: state.items
      .map((item) => ({ ...(item.item_id === undefined ? {} : { item_id: item.item_id }), wording: item.wording.trim() }))
      .filter((item) => item.wording !== ''),
  }
}

/** The boxes that would be refused, by the schema the server judges with — never a second copy of its rules. */
export type SetupFormProblems = Partial<Record<'name' | 'version' | 'description' | 'checklist', true>>

export function formProblems(state: SetupFormState): SetupFormProblems {
  const parsed = SetupInputSchema.safeParse(formInput(state))
  if (parsed.success) return {}
  const problems: SetupFormProblems = {}
  for (const issue of parsed.error.issues) {
    const field = issue.path[0]
    if (field === 'name' || field === 'version' || field === 'description' || field === 'checklist') problems[field] = true
  }
  return problems
}
