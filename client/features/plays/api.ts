import { hc } from 'hono/client'

import type { PlayTagged, PlayTagInput, UntaggedToday } from '../../../shared/schemas/play-tag.ts'
import type { PlayAppType } from '../../../server/http/play-routes.ts'
import { announceDayChanged } from '../../app/dayChanged.ts'
import { unwrap } from '../../app/useResource.ts'

/**
 * **A trade's play, settled after the fact** (PLAY-1A item 1.3, D-993) — a journal read and a journal write. The read is
 * a GET (the strip's specs hold every page to GETs on load); the write is sent only on his press, and every day view
 * reads again after it (`announceDayChanged`), so the card shows its play at once.
 */
const plays = hc<PlayAppType>('/api')

export async function readUntaggedToday(accountId: string, signal: AbortSignal): Promise<UntaggedToday> {
  return unwrap<UntaggedToday>(await plays.plays.accounts[':id']['untagged-today'].$get({ param: { id: accountId } }, { init: { signal } }))
}

export async function tagPlays(accountId: string, input: PlayTagInput): Promise<PlayTagged> {
  const tagged = await unwrap<PlayTagged>(await plays.plays.accounts[':id'].tag.$post({ param: { id: accountId }, json: input }))
  announceDayChanged()
  return tagged
}
