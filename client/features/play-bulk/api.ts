import { hc } from 'hono/client'

import type { PlayBulkAppType } from '../../../server/http/play-bulk-routes.ts'
import type { PlayBulkDone, PlayBulkExpect, PlayBulkPreview, PlayBulkUndone } from '../../../shared/schemas/play-bulk.ts'
import { announced } from '../../app/dayChanged.ts'
import { unwrap } from '../../app/useResource.ts'

/**
 * **The bulk change's three calls** (SETUP-BULK-1, D-1190): the preview — a read, a POST for its body — and the two writes, each
 * announced once it is answered, so «آمار», the challenge's line and an open preview read again (§4 «Refetch after a write»).
 */
const bulk = hc<PlayBulkAppType>('/api').plays.accounts[':id'].bulk

export async function readPreview(accountId: string, refs: readonly string[], setupId: string | null, signal: AbortSignal): Promise<PlayBulkPreview> {
  return unwrap<PlayBulkPreview>(await bulk.preview.$post({ param: { id: accountId }, json: { refs: [...refs], setup_id: setupId } }, { init: { signal } }))
}

export async function changePlays(accountId: string, refs: readonly string[], setupId: string, expect: PlayBulkExpect): Promise<PlayBulkDone> {
  return announced(unwrap<PlayBulkDone>(await bulk.$post({ param: { id: accountId }, json: { refs: [...refs], setup_id: setupId, expect } })))
}

export async function undoChange(accountId: string, batchId: string): Promise<PlayBulkUndone> {
  return announced(unwrap<PlayBulkUndone>(await bulk.undo.$post({ param: { id: accountId }, json: { batch_id: batchId } })))
}
