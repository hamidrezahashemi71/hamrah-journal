import { useState } from 'react'

import { SIM_OFFSET_CHOICES } from '../../../shared/sim/engine.ts'
import { useErrorText, useWords } from '../../app/locale/useWords.ts'
import { Button, Field, Select, TextInput, useToast } from '../../design/index.ts'
import { useDirty, useSettingsBlock } from '../settings/CategoryForm.tsx'
import settings from '../settings/Settings.module.css'
import { pickBarFile } from './api.ts'
import { SIM_SWITCH_WORDS } from './locale/index.ts'
import { useSimEngine, type SimEngineControl } from './useSimEngine.ts'
import styles from './SimShell.module.css'

/**
 * **`sim.json`, as two fields** (SIM-3 item 2, D-753): the bar file — Windows' own file dialog, starting where the last
 * one was; the path field stays for pasting — and the broker's clock, from a short list with its daylight-saving note.
 * The practice account needs no field: the simulator makes it on its first start (F2, D-741). Saving restarts a
 * running engine on the new values.
 *
 * **In Settings → «شبیه‌ساز»** since UX-6B (owner's ruling 2026-10-29, D-820) — its one home, saved by the category's
 * «ذخیره»; the band links here. His packs are their own block under it (`PacksEditor`).
 */
export function SimSettings() {
  const engine = useSimEngine()
  if (engine === null) return null
  return <Loaded key={engine.status === null ? 'none' : 'read'} engine={engine} />
}

function Loaded({ engine }: { engine: SimEngineControl }) {
  const { form: words, unreachable } = useWords(SIM_SWITCH_WORDS)
  const say = useToast()
  const errorText = useErrorText()
  const current = engine.status?.settings ?? null
  const [bars, setBars] = useState(current?.bars ?? '')
  const [offset, setOffset] = useState(current?.broker_offset_minutes ?? SIM_OFFSET_CHOICES[1])
  const choices: readonly number[] = SIM_OFFSET_CHOICES.includes(offset as (typeof SIM_OFFSET_CHOICES)[number]) ? SIM_OFFSET_CHOICES : [...SIM_OFFSET_CHOICES, offset]
  const labelOf = (minutes: number): string => (minutes === 120 ? words.winter : minutes === 180 ? words.summer : words.other(String(minutes)))
  const missing = current !== null && current.bars === bars && engine.status?.bars_found === false
  const { dirty, markSaved } = useDirty({ bars: bars.trim(), offset })

  useSettingsBlock('sim-settings', {
    dirty,
    valid: bars.trim() !== '',
    save: async () => {
      const sent = { bars: bars.trim(), offset }
      try {
        const error = await engine.saveSettings({ bars: sent.bars, broker_offset_minutes: offset })
        if (error !== null) return { state: 'failed', reason: error }
        markSaved(sent)
        return { state: 'saved' }
      } catch (cause: unknown) {
        return { state: 'failed', reason: cause instanceof Error ? cause.message : String(cause) }
      }
    },
  })

  return (
    <section className={`${settings.section} ${settings.form}`} aria-label={words.title} data-sim-settings>
      <h3 className={settings.legend}>{words.title}</h3>
      <div className={styles.row}>
        <Field label={words.bars} {...(missing ? { error: words.barsMissing } : {})}>
          {({ id, describedBy, invalid }) => (
            <TextInput id={id} aria-describedby={describedBy} value={bars} dir="ltr" invalid={invalid} data-sim-bars onChange={(event) => { setBars(event.target.value) }} />
          )}
        </Field>
        <Button size="sm" data-sim-pick onClick={() => {
          pickBarFile().then(
            (picked) => { if (picked !== null) setBars(picked) },
            (cause: unknown) => { say({ key: 'sim-pick', tone: 'error', text: errorText(cause, unreachable) }) },
          )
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
    </section>
  )
}
