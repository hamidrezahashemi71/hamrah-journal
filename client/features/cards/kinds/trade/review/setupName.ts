import { getSetup } from '../../../../../../shared/setups/index.ts'
import type { Words } from '../../../../../app/locale/words.ts'
import type en from './locale/en.ts'

export type ReviewWords = Words<typeof en>

/**
 * A setup as he reads it: its own name — Latin, the registry's, the same in both languages — or the words for "no
 * setup". Read by the trade's form, the card's line and the sizing panel's select, so the three say one thing.
 */
export function setupName(id: string, words: ReviewWords): string {
  return getSetup(id)?.name ?? words.setup.none
}

/** A checklist item's words, by its setup and its id. An item with no words yet reads as its id, never as nothing. */
export function itemLabel(setup: string, item: string, words: ReviewWords): string {
  const items: Readonly<Record<string, Readonly<Record<string, string>> | undefined>> = words.items
  return items[setup]?.[item] ?? item
}
