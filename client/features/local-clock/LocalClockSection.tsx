import { useState } from 'react'

import { useWords } from '../../app/locale/useWords.ts'
import { useDirty, useSettingsBlock } from '../settings/CategoryForm.tsx'
import styles from '../settings/Settings.module.css'
import { LOCAL_CLOCK_WORDS } from './locale/index.ts'
import { readLocalClock, writeLocalClock, type LocalClock } from './localClock.ts'

/**
 * **Settings → «ژورنال» → «نمایش ساعت محلی»** (WRAP-3-LIVE item 2, D-763): one tick, this browser's (`localClock.ts`),
 * kept by the category's «ذخیره» since UX-6B (D-819).
 */
export function LocalClockSection() {
  const words = useWords(LOCAL_CLOCK_WORDS)
  const [choice, setChoice] = useState<LocalClock>(() => readLocalClock())
  const { dirty, markSaved } = useDirty(choice)

  useSettingsBlock('local-clock', {
    dirty,
    valid: true,
    save: () => {
      if (!writeLocalClock(choice)) return Promise.resolve({ state: 'failed', reason: '' })
      markSaved(choice)
      return Promise.resolve({ state: 'saved' })
    },
  })

  return (
    <section className={styles.section} aria-label={words.label} data-local-clock-settings>
      <label className={styles.tick}>
        <input type="checkbox" checked={choice === 'shown'} data-local-clock onChange={(event) => { setChoice(event.target.checked ? 'shown' : 'hidden') }} />
        <span>{words.label}</span>
      </label>
    </section>
  )
}
