import type { CardKindId } from '../../../shared/card-kinds/types.ts'
import { CARD_KIND_LIST } from '../../../shared/card-kinds/index.ts'
import { tagLabel, type Tag } from '../../../shared/schemas/tag.ts'
import type { CardFilter } from './filter.ts'

/**
 * **What the day is filtered by, in words** (UX-12 item 9, his ruling (c) of 2026-11-23 14:51; D-1110) — pure: the chosen names
 * in the strip's own order — the kinds as the registry lists them, «پلن‌های فعال», «ستاره‌دار», his tags as he ordered them, «بدون
 * برچسب» — and nothing while the filter is off. A tag he has since archived is still named: it is why the day shows less.
 */
export interface FilterLineWords {
  readonly openPlans: string
  readonly starred: string
  readonly untagged: string
}

export function filterNames(filter: CardFilter, tags: readonly Tag[], words: FilterLineWords, nameOf: (kind: CardKindId) => string): string[] {
  return [
    ...CARD_KIND_LIST.filter((one) => filter.kinds.includes(one.id)).map((one) => nameOf(one.id)),
    ...(filter.openPlans ? [words.openPlans] : []),
    ...(filter.starred ? [words.starred] : []),
    ...tags.filter((tag) => filter.tags.includes(tag.id)).map((tag) => tagLabel(tag)),
    ...(filter.untagged ? [words.untagged] : []),
  ]
}

/** Whether the strip opens with its tags shown: only when one of them is chosen, so a chosen chip is never hidden. */
export const opensOnTags = (filter: CardFilter): boolean => filter.tags.length > 0 || filter.untagged
