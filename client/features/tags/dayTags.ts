import { createContext, use } from 'react'

import type { Tag } from '../../../shared/schemas/tag.ts'

/**
 * **The day's tags, for its cards' headers** (FIELD-1D, D-593) — read with the day (`DayView.tags`, `tag_list`), held
 * once by the day panel and read by each card's chips and «…» menu. `changed` is the page's re-read after a write,
 * as every other card write is followed: the day's own read is what the cards then show.
 */
export interface DayTags {
  /** The account's every tag, archived ones too — a chip on a card needs an archived tag's name and colour. */
  readonly list: readonly Tag[]
  /** Each card's tag ids, in his order. */
  readonly byCard: Readonly<Record<string, readonly string[]>>
  readonly changed: () => void
}

export const DayTagsContext = createContext<DayTags>({ list: [], byCard: {}, changed: () => undefined })

export const useDayTags = (): DayTags => use(DayTagsContext)

/** A card's tags as rows, in his order — an id the list does not hold (a moment between two reads) is skipped. */
export function tagsOfCard(tags: DayTags, cardId: string): Tag[] {
  return (tags.byCard[cardId] ?? []).flatMap((id) => tags.list.find((tag) => tag.id === id) ?? [])
}
