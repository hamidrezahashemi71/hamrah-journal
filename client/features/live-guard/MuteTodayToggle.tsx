import { useRef, type MouseEvent } from 'react'

import type { AlertEvent } from '../../../shared/schemas/alert-event.ts'
import type { MutedToday } from '../../../shared/schemas/telegram-prefs.ts'
import type { Words } from '../../app/locale/words.ts'
import { Speaker } from '../../design/index.ts'
import { setMutedToday } from './api.ts'
import { isMuted } from './muted.ts'
import type en from './locale/en.ts'
import styles from './AlertStrip.module.css'

/**
 * **This alert's voice, on its line** (FIELD-1C, D-585; one silence everywhere since UX-8 B1, D-981) — since DESK-NOTIFY-1B
 * (D-1137) the one face of every voice, the `Speaker` (his ruling of 2026-11-23 15:23: never the words «ساکت تا پایان روز»): on
 * while the alert may still reach him, off — the crossed speaker, a step fainter — once he has silenced this rule, for this
 * position or the account when the rule has none, until the broker day ends. Silenced, it stops its Windows toast, its phone
 * push, its pin under the fold and R29's banner; **its rule still holds** (S6). Its words are only its name and its tooltip
 * (§150 rows 8–10). A press undoes it from the same place. The line itself is never hidden.
 *
 * Offered only on a line that reached the Telegram step — it has a send or a skip — so a level he never sends to Telegram, or a
 * journal with no Telegram, shows none (unchanged; widening it is not asked). On a run's summary it acts for the run, and the
 * press never opens or closes the run. `data-mute-today` keeps its sense: `on` = silenced (`aria-pressed` is the voice's).
 */
export function MuteTodayToggle({ alert, muted, reachedTelegram, words, onChanged }: {
  alert: AlertEvent
  muted: readonly MutedToday[]
  reachedTelegram: boolean
  words: Words<typeof en>
  onChanged: () => void
}) {
  // One write at a time: a second press while the first is out would send the same value again, not its opposite.
  const writing = useRef(false)
  if (!reachedTelegram) return null
  const silenced = isMuted(muted, alert)

  async function toggle(): Promise<void> {
    if (writing.current) return
    writing.current = true
    try {
      await setMutedToday(alert.id, !silenced)
      onChanged()
    } finally {
      writing.current = false
    }
  }

  return (
    <span className={styles.voice} data-mute-today={silenced ? 'on' : 'off'}>
      <Speaker on={!silenced} label={words.muteToday.label} hint={silenced ? words.muteToday.off : words.muteToday.on} voice="mute_today"
        onToggle={(event: MouseEvent) => { event.preventDefault(); void toggle() }} />
    </span>
  )
}
