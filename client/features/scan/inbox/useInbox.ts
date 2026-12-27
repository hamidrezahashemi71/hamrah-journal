import { useEffect } from 'react'

import type { InboxView } from '../../../../shared/scan/inbox.ts'
import { useResource, type Resource } from '../../../app/useResource.ts'
import { readInbox } from './api.ts'

/** The reader's own beat (`server/scan/listener.ts`): a file appears on the page about as soon as it was read. */
const READ_EVERY_MS = 5_000

/** **The plan folder's answer, read again every five seconds while the page is in sight**, and at every write of the day (SCAN-2, D-1271). */
export function useInbox(accountId: string): Resource<InboxView> {
  const read = useResource((signal) => readInbox(accountId, signal), [accountId], { refetch: 'on-day-change' })
  const { reload } = read
  useEffect(() => {
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') reload() }, READ_EVERY_MS)
    return () => { window.clearInterval(timer) }
  }, [reload])
  return read
}
