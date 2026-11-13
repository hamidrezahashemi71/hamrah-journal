import { formatScaled, parseDecimalToScaled } from '../../../../shared/price.ts'
import { SetupInputSchema, type DayContextMark, type Setup, type SetupInput } from '../../../../shared/schemas/setup.ts'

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
  /** The version's own least R:R as typed — `1.00`; empty is none, and the account's stands (CTX-1). */
  readonly rrMin: string
  /** His «روز روند / روز رنج» mark — which day's prep pre-fills this version (PLAY-1A, D-991); null is none. */
  readonly dayContext: DayContextMark | null
  readonly items: readonly FormItem[]
  readonly nextKey: number
}

/** The form for a new setup, or for one that exists — exactly what its row holds. */
export function openingForm(setup: Pick<Setup, 'name' | 'version' | 'description' | 'own_exit_plan' | 'rr_min_hundredths' | 'day_context' | 'checklist'> | null): SetupFormState {
  const items = (setup?.checklist ?? []).map((item, key) => ({ key, item_id: item.item_id, wording: item.wording }))
  return {
    name: setup?.name ?? '',
    version: setup?.version ?? '',
    description: setup?.description ?? '',
    ownExitPlan: setup?.own_exit_plan === 1,
    rrMin: setup === null || setup.rr_min_hundredths === null ? '' : formatScaled(setup.rr_min_hundredths, 100),
    dayContext: setup?.day_context ?? null,
    items,
    nextKey: items.length,
  }
}

/** `1.00` → 100; empty → null (none); anything else → undefined, which `formProblems` refuses at its box. */
function readRrMin(text: string): number | null | undefined {
  if (text.trim() === '') return null
  try {
    return parseDecimalToScaled(text.trim(), 100, 'R:R')
  } catch {
    return undefined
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
    rr_min_hundredths: readRrMin(state.rrMin) ?? null,
    day_context: state.dayContext,
    checklist: state.items
      .map((item) => ({ ...(item.item_id === undefined ? {} : { item_id: item.item_id }), wording: item.wording.trim() }))
      .filter((item) => item.wording !== ''),
  }
}

/** The boxes that would be refused, by the schema the server judges with — never a second copy of its rules. */
export type SetupFormProblems = Partial<Record<'name' | 'version' | 'description' | 'rrMin' | 'checklist', true>>

export function formProblems(state: SetupFormState): SetupFormProblems {
  const parsed = SetupInputSchema.safeParse(formInput(state))
  // An unreadable minimum is sent as none by `formInput`, so it is refused here, before any save can send it.
  const problems: SetupFormProblems = readRrMin(state.rrMin) === undefined ? { rrMin: true } : {}
  if (parsed.success) return problems
  for (const issue of parsed.error.issues) {
    const field = issue.path[0]
    if (field === 'name' || field === 'version' || field === 'description' || field === 'checklist') problems[field] = true
    if (field === 'rr_min_hundredths') problems.rrMin = true
  }
  return problems
}
