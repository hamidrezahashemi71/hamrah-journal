import { useState } from 'react'

import { useWords } from '../../app/locale/useWords.ts'
import { Speaker } from '../../design/index.ts'
import { useDirty, useSettingsBlock } from '../settings/CategoryForm.tsx'
import styles from '../settings/Settings.module.css'
import { PLAN_CONDITIONS_WORDS } from './locale/index.ts'
import { pressedConditionSound, readConditionSound, writeConditionSound, type ConditionSound } from './sound.ts'

/**
 * **Settings → «هشدارها» → «صدای شرط‌های پلن»** (SIG-A engine, D-860): this browser's (`sound.ts`), off by default, kept by
 * the category's «ذخیره» like every other box of the pane (UX-6B, D-819). Since DESK-NOTIFY-1B (D-1137) a voice's row — its
 * name as the row's text, the `Speaker` at its end (§150 row 12); a press that turns it on plays the tone once, softly.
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
      <div className={styles.voiceRow}>
        <span className={styles.voiceName}>{words.title}</span>
        <Speaker on={choice === 'on'} label={words.title} hint={choice === 'on' ? words.on : words.off} voice="condition_sound" onToggle={() => { setChoice(pressedConditionSound(choice)) }} />
      </div>
    </section>
  )
}
