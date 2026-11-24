import { hc } from 'hono/client'

import type { VoiceColumn, VoiceSettings } from '../../../../shared/schemas/voice-settings.ts'
import type { LiveAppType } from '../../../../server/http/live-routes.ts'
import { announced } from '../../../app/dayChanged.ts'
import { unwrap } from '../../../app/useResource.ts'

/**
 * **The account's two voices** (DESK-NOTIFY-1, 0084; D-1097) — kept on the server, because each must speak while the page
 * is closed. A typed client from the routes' own type (D-007). A press writes one voice's column and nothing else.
 */
const live = hc<LiveAppType>('/api/live')

export async function readVoices(accountId: string, signal: AbortSignal): Promise<VoiceSettings> {
  return unwrap<VoiceSettings>(await live.accounts[':id'].voices.$get({ param: { id: accountId } }, { init: { signal } }))
}

/** One speaker pressed: that voice on or off — said on the write bus, so a view showing a voice reads again. Answers both voices as stored. */
export async function saveVoice(accountId: string, voice: VoiceColumn, on: boolean): Promise<VoiceSettings> {
  return announced(unwrap<VoiceSettings>(await live.accounts[':id'].voices.$put({ param: { id: accountId }, json: { voice, on } })))
}
