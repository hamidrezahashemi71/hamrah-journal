import { useState, type MouseEvent } from 'react'

import type { AlertEvent } from '../../../shared/schemas/alert-event.ts'
import type { MutedToday } from '../../../shared/schemas/telegram-prefs.ts'
import type { Words } from '../../app/locale/words.ts'
import { setMutedToday } from './api.ts'
import { isMuted } from './muted.ts'
import type en from './locale/en.ts'
import styles from './AlertStrip.module.css'

/**
 * **«ساکت کردن امروز» on an alert's line** (FIELD-1C, owner's brief of 2026-10-18; D-585): one press and this rule, for
 * this position — or the account, when the rule has none — goes to Telegram no more until the broker day ends. Pressed,
 * it is the small muted badge; pressed again, it undoes it. The line itself is never hidden, and nothing but the
 * Telegram send is held back.
 *
 * Offered only on a line that reached the Telegram step — it has a send or a skip — so a level he never sends to
 * Telegram, or a journal with no Telegram, shows no button. On a run's summary it acts for the run: its first alert
 * carries the same rule and subject as the rest. The press never opens or closes the run.
 */
export function MuteTodayToggle({ alert, muted, reachedTelegram, words, onChanged }: {
  alert: AlertEvent
  muted: readonly MutedToday[]
  reachedTelegram: boolean
  words: Words<typeof en>
  onChanged: () => void
}) {
  const [busy, setBusy] = useState(false)
  if (!reachedTelegram) return null
  const isOn = isMuted(muted, alert)

  async function toggle(event: MouseEvent): Promise<void> {
    event.preventDefault()
    setBusy(true)
    try {
      await setMutedToday(alert.id, !isOn)
      onChanged()
    } finally {
      setBusy(false)
    }
  }

  return (
    <button type="button" className={isOn ? `${styles.toggle} ${styles.muted}` : styles.toggle} aria-pressed={isOn} disabled={busy}
      title={isOn ? words.muteToday.undoHint : words.muteToday.hint} data-mute-today={isOn ? 'on' : 'off'}
      onClick={(event) => { void toggle(event) }}>
      {isOn ? words.muteToday.muted : words.muteToday.mute}
    </button>
  )
}
