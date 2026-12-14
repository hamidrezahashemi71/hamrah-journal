import type { ChecklistItem, Setup, SetupInput } from '../schemas/setup.ts'
import { SP2L_1_0_ID } from '../settings-before-0029.ts'

/**
 * **What saving a setup does** (SET-1, D-508) — the versioning rule, pure, so it is a tested function and not a habit
 * of the Settings page. Applied by `server/repository/setups.ts`, the one writer of the table, inside the transaction
 * that counts the cards; the answer says what was done, in a way the page can show.
 *
 * - **A version no card names is his to change freely**: name, version, checklist, exit plan, description — in place.
 * - **A version a card names is never edited.** Its name, its version label, whether it has its own exit plan and its
 *   checklist — every item, wording and place — stay as they were when the card was written, because the statistics
 *   will compare trades taken under one version.
 *   - Changing only the **description** is a correction, and is saved in place — and so is the **day mark**
 *     («روز روند / روز رنج», PLAY-1A, D-991): it says which day's prep pre-fills the version, nothing a card already says.
 *   - Changing the checklist, the exit-plan flag or its least R:R (CTX-1) saves a **new version**: a new row with a new version label
 *     (`SP2L v1.1`), and the old one untouched. A new label is therefore required, and must differ from the old.
 *   - Changing only the name or the version label of a version in use is refused: that is renaming history.
 *
 * "Names" counts every card, deleted ones too — a deleted card is restored whole (D-218).
 */
/** The discriminant is `how`, not `kind`: `kind === …` is the card-kind lint rule's selector (ARCHITECTURE.md §7's collision). */
export type SetupEdit =
  | { readonly how: 'unchanged' }
  | { readonly how: 'in-place'; readonly fields: 'all' | 'description' }
  | { readonly how: 'new-version' }
  | { readonly how: 'refused'; readonly reason: 'needs-a-new-version-label' | 'renames-a-version-in-use' }

type Compared = Pick<Setup, 'name' | 'version' | 'description' | 'own_exit_plan' | 'rr_min_hundredths' | 'day_context' | 'checklist'>

/**
 * **Whether a version is "in use", and so never edited.** A card names it — or it is `SP2L@1.0`, the one setup that
 * existed before the list did (`data-integrity-reviewer`, D-515): every backup taken before 0029 may hold trades
 * answering that version's eight items, whatever cards the journal holds today. Edited in place while no card named
 * it, it would no longer be the checklist those answers were given to, and such a backup would be refused at restore
 * for an answer "outside" a checklist he had since shortened. So it is held as every version in use is: a change is a
 * new version.
 *
 * **Or a bulk change of plays moved cards off it** (`moved_off`, SETUP-BULK-1, D-1189): one press puts them back on it, and
 * rewritten meanwhile it would be another play under the same id — a card saying what was never said of it.
 */
export function isSetupInUse(setup: { readonly id: string; readonly cards: number; readonly moved_off?: true }): boolean {
  return setup.cards > 0 || setup.moved_off === true || setup.id === SP2L_1_0_ID
}

/** Whether two checklists are the same list: the same items, with the same words, in the same order. */
export function sameChecklist(before: readonly ChecklistItem[], after: SetupInput['checklist']): boolean {
  return before.length === after.length && before.every((item, index) => item.item_id === after[index]?.item_id && item.wording === after[index].wording)
}

export function planSetupEdit(current: Compared, inUse: boolean, input: SetupInput): SetupEdit {
  const relabelled = current.name !== input.name || current.version !== input.version
  const rules = current.own_exit_plan !== input.own_exit_plan || current.rr_min_hundredths !== input.rr_min_hundredths || !sameChecklist(current.checklist, input.checklist)
  // The description and the day mark are notes about the version, not its rules: both are saved in place (D-991).
  const described = current.description !== input.description || current.day_context !== input.day_context

  if (!relabelled && !rules && !described) return { how: 'unchanged' }
  if (!inUse) return { how: 'in-place', fields: 'all' }
  if (rules) {
    // The new row keeps the setup's name: it is the same setup, in its next version.
    return current.name === input.name && current.version !== input.version ? { how: 'new-version' } : { how: 'refused', reason: 'needs-a-new-version-label' }
  }
  if (relabelled) return { how: 'refused', reason: 'renames-a-version-in-use' }
  return { how: 'in-place', fields: 'description' }
}

/**
 * **The checklist as it is stored, each item with its id.** An item carried over keeps its id, so the same question
 * can be followed from one version to the next and a card's answers still key onto it. A new item takes the smallest
 * whole number, as text, that no item of this list holds — `9` after `1` … `8` — which is how SP2L v1.0's ids were
 * written. An id given twice is refused by the schema, not repaired here.
 *
 * **Nor one any version of the setup ever held** (`before`): an item he removed takes its id with it, so a line added
 * in `v1.2` is never given the id of a different question `v1.0` asked — one id, one question, across the versions of
 * a setup.
 *
 * **And an id is kept only by an item of the version being edited** (`own`, when given): an id the request merely
 * claims — one of another version's, or an invented one — is not carried, and its line is given a new id like any new
 * line (`data-integrity-reviewer`'s note, D-515). Without `own` every id given is kept, as a restore needs.
 */
export function withItemIds(checklist: SetupInput['checklist'], before: readonly string[] = [], own?: readonly string[]): ChecklistItem[] {
  const kept = (item: SetupInput['checklist'][number]): string | undefined => (item.item_id !== undefined && (own === undefined || own.includes(item.item_id)) ? item.item_id : undefined)
  const taken = new Set([...before, ...checklist.flatMap((item) => kept(item) ?? [])])
  let next = 1
  return checklist.map((item) => {
    const id = kept(item)
    if (id !== undefined) return { item_id: id, wording: item.wording }
    while (taken.has(String(next))) next += 1
    taken.add(String(next))
    return { item_id: String(next), wording: item.wording }
  })
}
