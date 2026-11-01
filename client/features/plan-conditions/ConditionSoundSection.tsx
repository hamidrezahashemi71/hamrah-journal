import { useState } from 'react'

import { useWords } from '../../app/locale/useWords.ts'
import { useDirty, useSettingsBlock } from '../settings/CategoryForm.tsx'
import styles from '../settings/Settings.module.css'
import { PLAN_CONDITIONS_WORDS } from './locale/index.ts'
import { readConditionSound, writeConditionSound, type ConditionSound } from './sound.ts'

/**
 * **Settings → «هشدارها» → «صدای شرط‌های پلن»** (SIG-A engine, D-860): one tick, this browser's (`sound.ts`), off by
 * default, kept by the category's «ذخیره» like every other box of the pane (UX-6B, D-819).
 */
export function ConditionSoundSection() {
  const words = useWords(PLAN_CONDITIONS_WORDS).sound
  const [choice, setChoice] = useState<ConditionSound>(() => readConditionSound())
  const { dirty, markSaved } = useDirty(choice)

  useSettingsBlock('condition-sound', {
    dirty,
    valid: true,
    save: () => {
      if (!writeConditionSound(choice)) return Promise.resolve({ state: 'failed', reason: '' })
      markSaved(choice)
      return Promise.resolve({ state: 'saved' })
    },
  })

  return (
    <section className={styles.section} aria-label={words.title} data-condition-sound-settings>
      <label className={styles.tick}>
        <input type="checkbox" checked={choice === 'on'} data-condition-sound onChange={(event) => { setChoice(event.target.checked ? 'on' : 'off') }} />
        <span>{words.label}</span>
      </label>
    </section>
  )
}
