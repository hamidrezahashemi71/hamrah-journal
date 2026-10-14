import { useState } from 'react'

import { valueIdOfSubject } from '../../../shared/news/news-alerts.ts'
import type { AlertEvent } from '../../../shared/schemas/alert-event.ts'
import type { Words } from '../../app/locale/words.ts'
import { setNewsIgnored } from './api.ts'
import type en from './locale/en.ts'
import styles from './AlertStrip.module.css'

/**
 * **«نادیده» on a high-impact release's row** (5L-D, owner's brief 2026-10-14): one press and R22 and R23 say nothing
 * more about that release — so ignoring it at the fifteen-minute warning stops the five-minute one. Pressed again, it
 * warns again. Only on R22 and R23 rows; anything else has no toggle.
 */
export function NewsToggle({ alert, accountId, ignored, words, onChanged }: {
  alert: AlertEvent
  accountId: string
  ignored: ReadonlySet<string>
  words: Words<typeof en>
  onChanged: () => void
}) {
  const [busy, setBusy] = useState(false)
  const valueId = alert.rule === 'R22' || alert.rule === 'R23' ? valueIdOfSubject(alert.subject) : null
  if (valueId === null) return null
  const isIgnored = ignored.has(valueId)

  async function toggle(id: string): Promise<void> {
    setBusy(true)
    try {
      await setNewsIgnored(accountId, id, alert.broker_day, !isIgnored)
      onChanged()
    } finally {
      setBusy(false)
    }
  }

  return (
    <button type="button" className={styles.toggle} aria-pressed={isIgnored} disabled={busy} data-news-ignore={valueId} onClick={() => { void toggle(valueId) }}>
      {isIgnored ? words.news.ignored : words.news.ignore}
    </button>
  )
}
