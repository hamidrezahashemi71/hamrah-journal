import { useEffect, useState } from 'react'

import { useWords } from '../../app/locale/useWords.ts'
import { Button, Field, TextArea } from '../../design/index.ts'
import { readSimPacks, saveSimPacks } from './api.ts'
import { SIM_SWITCH_WORDS } from './locale/index.ts'
import styles from './SimShell.module.css'

/**
 * **His packs, as the file's own text** (SIM-3 item 3, D-755; scope-warden: a raw JSON field, no pack editor). Saved
 * only when it parses into a valid list; otherwise the server's sentence says where — by line and column, or by field
 * — and his text stays on screen (UX rule 4).
 */
export function PacksEditor() {
  const words = useWords(SIM_SWITCH_WORDS).form
  const [text, setText] = useState<string | null>(null)
  const [said, setSaid] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    readSimPacks().then((read) => { if (live) { setText(read.text); setSaid(read.error) } }, () => undefined)
    return () => { live = false }
  }, [])

  if (text === null) return null
  const save = (): void => {
    setBusy(true)
    saveSimPacks(text)
      .then((read) => {
        setSaid(read.error ?? words.packsSaved)
        if (read.error === null) setText(read.text)
      }, () => undefined)
      .finally(() => { setBusy(false) })
  }

  return (
    <div className={styles.row} data-sim-packs>
      <Field label={words.packs} hint={words.packsHint}>
        {({ id, describedBy }) => (
          <TextArea id={id} aria-describedby={describedBy} rows={8} value={text} data-sim-packs-text onChange={(event) => { setText(event.target.value) }} />
        )}
      </Field>
      <Button size="sm" disabled={busy} data-sim-packs-save onClick={save}>{words.packsSave}</Button>
      {said === null ? null : <span className={styles.note} role="status" dir="auto">{said}</span>}
    </div>
  )
}
