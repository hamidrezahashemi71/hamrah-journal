import { createContext, useContext } from 'react'

import type { AiSourceInUse } from '../../../shared/schemas/ai-source.ts'
import type { SetupInUse } from '../../../shared/schemas/setup.ts'

/**
 * **The two lists he keeps on the Settings page, for every screen that reads them** (SET-1, migration 0029): the
 * setups a `#trade` may name — with their checklists — and the AIs an `#analysis` or a `#note` may name.
 *
 * Until 0029 the setups were a constant any file could import. They are rows now, so they are read once by the shell
 * (`SettingsListsProvider`) and handed down by context: the trade's form and its line, the sizing panel — which may
 * not fetch (`sizing/read-only.test.ts`) — and the author's select and badge all read the same list, and one `reload`
 * after any change to either brings every one of them up to date.
 *
 * **Empty until read, never absent**: a card drawn before the lists arrive shows its setup's id in place of its name
 * for that moment (`setupName`) and an AI badge with no name, and nothing throws.
 */
export interface SettingsLists {
  readonly setups: readonly SetupInUse[]
  readonly sources: readonly AiSourceInUse[]
  /** Read both again — after a save on the Settings page, a source added from a card's form, or a restore. */
  readonly reload: () => void
}

/** Hoisted, so "not read yet" is one object and a consumer's memo does not turn over on every render. */
export const NO_SETTINGS_LISTS: SettingsLists = { setups: [], sources: [], reload: () => undefined }

export const SettingsListsContext = createContext<SettingsLists>(NO_SETTINGS_LISTS)

export function useSettingsLists(): SettingsLists {
  return useContext(SettingsListsContext)
}
