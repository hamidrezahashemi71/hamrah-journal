import type { Setup } from '../../../../../../shared/schemas/setup.ts'
import { getSetup, MAIN_PLAY_NAME, NO_SETUP_ID, setupTitle } from '../../../../../../shared/setups/index.ts'
import type { Words } from '../../../../../app/locale/words.ts'
import type en from './locale/en.ts'

export type ReviewWords = Words<typeof en>

/**
 * A setup as he reads it: its own name and version — `SP2L v1.0`, his words, the same in both languages — or «Main», the
 * built-in play (HOUG-1, D-1026). Read by the trade's form, the card's line and the sizing panel's select, so the three
 * say one thing.
 *
 * Since 0029 the names are rows of the Settings list (SET-1). **A setup the list does not hold reads as its id, never
 * as nothing** — the moment before the list arrives, or a card from a journal whose list could not be read.
 */
export function setupName(id: string, _words: ReviewWords, setups: readonly Setup[]): string {
  if (id === NO_SETUP_ID) return MAIN_PLAY_NAME
  const setup = getSetup(setups, id)
  return setup === null ? id : (setupTitle(setup) ?? MAIN_PLAY_NAME)
}

/**
 * A checklist item's words: his own, one wording, as he typed it on the Settings page — no longer a word of either
 * locale (SET-1, D-507). An item the list does not hold reads as its id, never as nothing.
 */
export function itemLabel(setup: string, item: string, setups: readonly Setup[]): string {
  return getSetup(setups, setup)?.checklist.find((one) => one.item_id === item)?.wording ?? item
}
