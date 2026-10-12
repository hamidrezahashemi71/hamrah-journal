import { useCallback, useMemo, type ReactNode } from 'react'

import { useResource } from '../../app/useResource.ts'
import { listAiSources, listSetups } from './api.ts'
import { NO_SETTINGS_LISTS, SettingsListsContext, type SettingsLists } from './lists.ts'

/**
 * Reads the two Settings lists once, above every page, and reads them again when asked (`lists.ts`) — or when the
 * journal was replaced under them: `journal` is the shell's count of restores, as the sidebar's account list uses it.
 *
 * A list that could not be read is an empty list here. The Settings page reads through the same context and says so
 * itself; a card must not fail to draw because a list of names did not arrive.
 */
export function SettingsListsProvider({ journal, children }: { journal: number; children: ReactNode }) {
  const setups = useResource(listSetups, [journal])
  const sources = useResource(listAiSources, [journal])
  const reloadSetups = setups.reload
  const reloadSources = sources.reload

  // One function for the life of the provider, so a screen may ask for a re-read in an effect without asking forever.
  const reload = useCallback(() => {
    reloadSetups()
    reloadSources()
  }, [reloadSetups, reloadSources])

  const value = useMemo<SettingsLists>(
    () => ({ setups: setups.data ?? NO_SETTINGS_LISTS.setups, sources: sources.data ?? NO_SETTINGS_LISTS.sources, reload }),
    [setups.data, sources.data, reload],
  )
  return <SettingsListsContext value={value}>{children}</SettingsListsContext>
}
