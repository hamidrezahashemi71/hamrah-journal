import type { Tag } from '../../../shared/schemas/tag.ts'
import { foldForSearch } from '../../../shared/search/fold.ts'

/** One heading of the menu and the tags under it — a card's one list, or one account's of the journal's (TAG-2). */
export interface TagSection {
  readonly key: string
  readonly heading: string
  readonly tags: readonly Tag[]
}

/** A section as the menu draws it now: the rows the query leaves, and how many it offered before the query. */
export interface ShownSection {
  readonly section: TagSection
  readonly rows: readonly Tag[]
  readonly offered: number
}

/**
 * **The tag menu's rows** (UX-13 item 1, the plan's §2.1–2.2; D-1153) — each section's active tags, and an archived one
 * only while carried (so it can be taken off, never put on); **ticked first**, in the order the thing carries them, then
 * the rest in his order; and, with a query, only those whose name holds it (`foldForSearch`: «همجهت» finds «هم‌جهت روند»,
 * an Arabic yeh finds a Persian one). The rows are what is SHOWN — a tick still builds the next set from `carried`, never
 * from them, so a carried tag the query hides stays in the set sent (MINOR 6).
 */
export function tagRows(sections: readonly TagSection[], carried: readonly string[], query: string): ShownSection[] {
  const wanted = foldForSearch(query)
  return sections.map((section) => {
    const offered = section.tags.filter((tag) => tag.archived_at === null || carried.includes(tag.id))
    const ticked = carried.flatMap((id) => offered.filter((tag) => tag.id === id))
    const rest = offered.filter((tag) => !carried.includes(tag.id))
    const rows = [...ticked, ...rest].filter((tag) => wanted === '' || foldForSearch(tag.name).includes(wanted))
    return { section, rows, offered: offered.length }
  })
}

/**
 * **The row a plain Enter in the box ticks** (§2.1, data-integrity-reviewer's MAJOR 1): the first row shown — and NONE
 * while the box holds nothing but space, so a reflexive Enter on the box the menu opens with never takes a tag off (the
 * first row is a ticked one). An auto-repeated Enter never reaches here (`boxKeyOf`).
 */
export function enterRow(shown: readonly ShownSection[], query: string): Tag | null {
  if (foldForSearch(query) === '') return null
  return shown.flatMap((one) => one.rows)[0] ?? null
}
