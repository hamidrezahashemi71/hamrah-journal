import type { AiSource, AiSourceInUse } from '../../../shared/schemas/ai-source.ts'
import type { Setup, SetupInput, SetupInUse } from '../../../shared/schemas/setup.ts'
import type { SetupEdit } from '../../../shared/setups/edit.ts'
import { api } from '../../app/rpc.ts'
import { unwrap } from '../../app/useResource.ts'
import { announceDayChanged, announced } from '../../app/dayChanged.ts'

/**
 * Every request about the two Settings lists — setups and AI sources (SET-1, migration 0029) — in one place, through
 * the typed client (D-007).
 */

export async function listSetups(signal: AbortSignal): Promise<SetupInUse[]> {
  return unwrap<SetupInUse[]>(await api.api.setups.$get(undefined, { init: { signal } }))
}

export async function createSetup(input: SetupInput): Promise<Setup> {
  return announced(unwrap<Setup>(await api.api.setups.$post({ json: input })))
}

/**
 * What saving a setup came to. `refused` is not a failure of the request: the server decided, by the versioning rule,
 * that this change needs a new version label — the page asks for one and sends again (`shared/setups/edit.ts`).
 */
export type SetupSaveResult =
  | { readonly state: 'saved'; readonly how: Exclude<SetupEdit['how'], 'refused'> }
  | { readonly state: 'refused'; readonly reason: Extract<SetupEdit, { how: 'refused' }>['reason'] }

export async function saveSetup(id: string, input: SetupInput): Promise<SetupSaveResult> {
  const response = await api.api.setups[':id'].$put({ param: { id }, json: input })
  // A 409 is the versioning rule's answer, not a failure: its body names the reason, and nothing was written.
  if (response.status === 409) return { state: 'refused', reason: ((await response.json()) as { refused: Extract<SetupSaveResult, { state: 'refused' }>['reason'] }).refused }
  const body = await unwrap<{ saved: Exclude<SetupEdit['how'], 'refused'> }>(response)
  announceDayChanged()
  return { state: 'saved', how: body.saved }
}

export async function retireSetup(id: string): Promise<Setup> {
  return announced(unwrap<Setup>(await api.api.setups[':id'].retire.$post({ param: { id } })))
}

export async function listAiSources(signal: AbortSignal): Promise<AiSourceInUse[]> {
  return unwrap<AiSourceInUse[]>(await api.api['ai-sources'].$get(undefined, { init: { signal } }))
}

export async function createAiSource(name: string): Promise<AiSource> {
  return announced(unwrap<AiSource>(await api.api['ai-sources'].$post({ json: { name } })))
}

export async function updateAiSource(id: string, patch: { name?: string; hidden?: 0 | 1 }): Promise<AiSource> {
  return announced(unwrap<AiSource>(await api.api['ai-sources'][':id'].$patch({ param: { id }, json: patch })))
}

export async function deleteAiSource(id: string): Promise<void> {
  await unwrap<unknown>(await api.api['ai-sources'][':id'].$delete({ param: { id } }))
  announceDayChanged()
}
