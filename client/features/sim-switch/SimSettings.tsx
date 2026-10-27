import { useState } from 'react'

import { SIM_OFFSET_CHOICES } from '../../../shared/sim/engine.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, Field, Select, TextInput } from '../../design/index.ts'
import { pickBarFile } from './api.ts'
import { PacksEditor } from './PacksEditor.tsx'
import { SIM_SWITCH_WORDS } from './locale/index.ts'
import { useSimEngine } from './useSimEngine.ts'
import styles from './SimShell.module.css'

/**
 * **`sim.json`, as two fields** (SIM-3 item 2, D-753): the bar file — Windows' own file dialog, starting where the last
 * one was; the path field stays for pasting — and the broker's clock, from a short list with its daylight-saving note.
 * The practice account needs no field: the simulator makes it on its first start (F2, D-741). Saving restarts a
 * running engine on the new values. His scenario packs sit under them, as the file's own text (D-755).
 */
export function SimSettings({ onClose }: { readonly onClose: () => void }) {
  const words = useWords(SIM_SWITCH_WORDS).form
  const engine = useSimEngine()
  const current = engine?.status?.settings ?? null
  const [bars, setBars] = useState(current?.bars ?? '')
  const [offset, setOffset] = useState(current?.broker_offset_minutes ?? SIM_OFFSET_CHOICES[1])
  const [said, setSaid] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  if (engine === null) return null
  const choices: readonly number[] = SIM_OFFSET_CHOICES.includes(offset as (typeof SIM_OFFSET_CHOICES)[number]) ? SIM_OFFSET_CHOICES : [...SIM_OFFSET_CHOICES, offset]
  const labelOf = (minutes: number): string => (minutes === 120 ? words.winter : minutes === 180 ? words.summer : words.other(String(minutes)))
  const missing = current !== null && current.bars === bars && engine.status?.bars_found === false

  const save = (): void => {
    setBusy(true)
    engine.saveSettings({ bars: bars.trim(), broker_offset_minutes: offset })
      .then((error) => { setSaid(error ?? words.saved) }, () => undefined)
      .finally(() => { setBusy(false) })
  }

  return (
    <form className={styles.form} aria-label={words.title} data-sim-settings onSubmit={(event) => { event.preventDefault(); save() }}>
      <div className={styles.row}>
        <Field label={words.bars} {...(missing ? { error: words.barsMissing } : {})}>
          {({ id, describedBy, invalid }) => (
            <TextInput id={id} aria-describedby={describedBy} value={bars} dir="ltr" invalid={invalid} data-sim-bars onChange={(event) => { setBars(event.target.value) }} />
          )}
        </Field>
        <Button size="sm" disabled={busy} data-sim-pick onClick={() => {
          pickBarFile().then((picked) => { if (picked !== null) setBars(picked) }, () => undefined)
        }}>
          {words.pick}
        </Button>
      </div>
      <div className={styles.row}>
        <Field label={words.offset} hint={words.dst}>
          {({ id, describedBy }) => (
            <Select id={id} aria-describedby={describedBy} value={String(offset)} data-sim-offset onChange={(event) => { setOffset(Number(event.target.value)) }}>
              {choices.map((minutes) => <option key={minutes} value={String(minutes)}>{labelOf(minutes)}</option>)}
            </Select>
          )}
        </Field>
      </div>
      <p className={styles.note}>{words.account}</p>
      {/* His packs (D-755): a raw JSON field, saved on its own button — not this form's. */}
      <PacksEditor />
      <div className={styles.row}>
        <Button type="submit" size="sm" variant="primary" disabled={busy || bars.trim() === ''} data-sim-save>{words.save}</Button>
        <Button size="sm" variant="ghost" onClick={onClose}>{words.close}</Button>
        {said === null ? null : <span className={styles.note} role="status" dir="auto">{said}</span>}
      </div>
    </form>
  )
}
