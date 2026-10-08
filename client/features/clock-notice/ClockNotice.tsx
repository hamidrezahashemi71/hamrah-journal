import { useState } from 'react'

import type { ClockChange } from '../../../shared/clock-history.ts'
import { useWords } from '../../app/locale/useWords.ts'
import type { Resource } from '../../app/useResource.ts'
import { Button } from '../../design/index.ts'
import { dismissClockChange } from './api.ts'
import { CLOCK_NOTICE_WORDS } from './locale/index.ts'
import { formatOffset } from './offset.ts'
import styles from './ClockNotice.module.css'

/**
 * **The broker's clock moved — said once** (owner's ruling, day 23B-4). Beside the balance, while a change he has not
 * dismissed is kept; "Got it" stamps it and it never comes back. It explains, it asks nothing: every deal is already
 * placed by the clock of its own date, and no written card is re-dated. A failed dismissal leaves the notice up.
 */
export function ClockNotice({ changes, accountId }: { changes: Resource<readonly ClockChange[]>; accountId: string }) {
  const words = useWords(CLOCK_NOTICE_WORDS)
  const [busy, setBusy] = useState(false)
  const change = changes.data?.at(-1)
  if (change === undefined) return null

  const dismiss = async (): Promise<void> => {
    setBusy(true)
    try {
      for (const one of changes.data ?? []) await dismissClockChange(accountId, one)
    } finally {
      setBusy(false)
      changes.reload()
    }
  }
  return (
    <p className={styles.notice} role="status" data-clock-notice={change.broker_day}>
      <span>{words.moved(formatOffset(change.from_minutes), formatOffset(change.to_minutes), change.broker_day)}</span>
      <Button variant="ghost" size="sm" disabled={busy} onClick={() => { void dismiss() }}>{words.dismiss}</Button>
    </p>
  )
}
