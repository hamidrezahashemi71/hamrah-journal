import { hc } from 'hono/client'

import type { inboxRoutes } from '../../../../server/scan/inbox-routes.ts'
import type { InboxView } from '../../../../shared/scan/inbox.ts'
import { unwrap } from '../../../app/useResource.ts'

/** **The plan folder, as the page reads it** (SCAN-2, D-1271) — typed from its routes (D-007): today's ready files, and one set aside. */
const scan = hc<ReturnType<typeof inboxRoutes>>('/api/scan')

export async function readInbox(accountId: string, signal: AbortSignal): Promise<InboxView> {
  return unwrap<InboxView>(await scan.accounts[':id'].inbox.$get({ param: { id: accountId } }, { init: { signal } }))
}

/** «کنار گذاشتن». A 409 — the file is not ready any more — is no failure: the next read shows what it is. */
export async function setAside(accountId: string, file: string): Promise<void> {
  const answer = await scan.accounts[':id'].inbox[':file'].dismiss.$post({ param: { id: accountId, file } })
  if (answer.status !== 409) await unwrap<unknown>(answer)
}
