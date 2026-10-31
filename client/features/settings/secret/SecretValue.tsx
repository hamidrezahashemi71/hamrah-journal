import { useState } from 'react'

import { writeToClipboard } from '../../../app/clipboard.ts'
import { useErrorText, useWords } from '../../../app/locale/useWords.ts'
import { Button, Field, IconButton, TextInput, useToast } from '../../../design/index.ts'
import { COMMON_WORDS } from '../../../design/locale/index.ts'
import { SECRET_WORDS } from './locale/index.ts'
import styles from './SecretValue.module.css'

/**
 * **A secret that is set: its last four, an eye, a copy, and «توکن جدید»** (UX-7 item 1, D-846) — the executor's token,
 * which must be pasted into the EA's input, and the Telegram bot token. The box is gone by default: the value shows
 * masked; the eye reads it once from its one route (`reveal`) and shows it, and a second press drops it; the copy reads
 * it if it is not shown, writes it to the clipboard and keeps nothing. **The page holds it only while it is shown** —
 * hidden, unmounted or replaced, it is gone. «توکن جدید» opens the caller's box for a replacement, saved once as before.
 */
export function SecretValue({ label, last4, reveal, onReplace, marker }: {
  label: string
  last4: string
  reveal: () => Promise<string>
  onReplace: () => void
  marker: 'executor' | 'telegram'
}) {
  const words = useWords(SECRET_WORDS)
  const common = useWords(COMMON_WORDS)
  const errorText = useErrorText()
  const say = useToast()
  const [shown, setShown] = useState<string | null>(null)
  const [reading, setReading] = useState(false)

  async function read(): Promise<string | null> {
    setReading(true)
    try {
      return await reveal()
    } catch (cause: unknown) {
      say({ key: `secret-${marker}`, tone: 'error', text: words.revealFailed(errorText(cause, common.somethingWrong)) })
      return null
    } finally {
      setReading(false)
    }
  }
  async function toggle(): Promise<void> {
    if (shown !== null) return void setShown(null)
    setShown(await read())
  }
  async function copy(): Promise<void> {
    const value = shown ?? (await read())
    if (value === null) return
    const outcome = await writeToClipboard(value)
    say(outcome === 'copied'
      ? { key: `secret-copy-${marker}`, tone: 'success', text: words.copied }
      : { key: `secret-copy-${marker}`, tone: 'error', text: words.copyFailed })
  }

  return (
    <Field label={label}>
      {({ id, describedBy }) => (
        <div className={styles.row}>
          <TextInput id={id} aria-describedby={describedBy} readOnly dir="ltr" value={shown ?? `••••••••${last4}`} data-secret-value={marker} data-secret-shown={shown !== null} />
          <IconButton icon={shown === null ? 'show' : 'hide'} label={shown === null ? words.show : words.hide} disabled={reading} onClick={() => { void toggle() }} data-secret-eye />
          <IconButton icon="copy" label={words.copy} disabled={reading} onClick={() => { void copy() }} data-secret-copy />
          <Button size="sm" variant="secondary" onClick={() => { setShown(null); onReplace() }} data-secret-replace>{words.replace}</Button>
        </div>
      )}
    </Field>
  )
}
