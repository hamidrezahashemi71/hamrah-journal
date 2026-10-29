import { useState } from 'react'

import { useWords } from '../../app/locale/useWords.ts'
import { useResource } from '../../app/useResource.ts'
import { Button, useToast } from '../../design/index.ts'
import { markCarryOverSeen, readCarryOver } from './api.ts'
import { DAY_REVIEW_WORDS } from './locale/index.ts'
import styles from './DayReview.module.css'

/**
 * **«یک کار برای فردا», on the day after** (DAY-REVIEW-1, item 5, D-541): what the newest review set for the next day,
 * shown above the day he has opened — **once**. It stays until he closes it, because a line that vanished on its own
 * first render could be missed; closing it stamps the review (`tomorrow_seen_at`), and it never comes back — on this
 * browser or any other, since the once is the journal's and not the browser's.
 *
 * A failed stamp leaves the line up: better seen twice than lost.
 */
export function CarryOver({ accountId, day }: { accountId: string; day: string }) {
  const words = useWords(DAY_REVIEW_WORDS).carryOver
  const line = useResource((signal) => readCarryOver(accountId, day, signal), [accountId, day])
  const [busy, setBusy] = useState(false)
  const [closed, setClosed] = useState<string | null>(null)
  const say = useToast()
  if (line.data === null || line.data.review_id === closed) return null
  const { review_id, day: from, text } = line.data

  const dismiss = async (): Promise<void> => {
    setBusy(true)
    try {
      await markCarryOverSeen(review_id)
      setClosed(review_id)
    } catch {
      // Left up, to be closed again — and said (DS-2 item 00, D-823), or the press looks like it did nothing.
      say({ key: 'carry-over', tone: 'error', text: words.notClosed })
    } finally {
      setBusy(false)
    }
  }
  return (
    <p className={styles.carry} role="status" data-carry-over={from}>
      <span>{words.line(from, <bdi dir="auto">{text}</bdi>)}</span>
      <Button variant="ghost" size="sm" disabled={busy} onClick={() => { void dismiss() }}>{words.dismiss}</Button>
    </p>
  )
}
