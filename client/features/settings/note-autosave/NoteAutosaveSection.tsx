import { useState } from 'react'

import { useWords } from '../../../app/locale/useWords.ts'
import { AUTOSAVE_SECONDS, readAutosaveSeconds, writeAutosaveSeconds, type AutosaveSeconds } from '../../note-editor/autosave.ts'
import { NOTE_EDITOR_WORDS } from '../../note-editor/locale/index.ts'
import { useDirty, useSettingsBlock } from '../CategoryForm.tsx'
import styles from '../Settings.module.css'

/**
 * **Settings → «ژورنال» → «ذخیرهٔ خودکار یادداشت»** (NOTE-1A, the brief's item 2: "autosave on an interval (a setting,
 * default 30 s)"): how often the #note open in the editor is written — 15 s, 30 s, 1 or 2 minutes. A preference of this
 * browser (`autosave.ts`), as the live quote's interval is (D-578), taken by the next editor opened. Nothing is sent to
 * the journal. Kept by the category's «ذخیره», like every other box of the pane.
 */
export function NoteAutosaveSection() {
  const words = useWords(NOTE_EDITOR_WORDS).settings
  const [seconds, setSeconds] = useState<AutosaveSeconds>(() => readAutosaveSeconds())
  const { dirty, markSaved } = useDirty(seconds)

  useSettingsBlock('note-autosave', {
    dirty,
    valid: true,
    save: () => {
      // This browser's storage refused it: said as a failure, and the choice stays on screen.
      if (!writeAutosaveSeconds(seconds)) return Promise.resolve({ state: 'failed', reason: '' })
      markSaved(seconds)
      return Promise.resolve({ state: 'saved' })
    },
  })

  return (
    <section className={styles.section} aria-labelledby="note-autosave-title" data-note-autosave-settings>
      <div className={styles.head}>
        <h2 className={styles.title} id="note-autosave-title">{words.title}</h2>
      </div>
      <p className={styles.intro}>{words.note}</p>
      <fieldset className={styles.levels}>
        <legend className={styles.meta}>{words.every}</legend>
        {AUTOSAVE_SECONDS.map((choice) => (
          <label key={choice} className={styles.tick}>
            <input type="radio" name="note-autosave-seconds" checked={seconds === choice} data-note-autosave-seconds={choice}
              onChange={() => { setSeconds(choice) }} />
            <span>{words.choices[choice]}</span>
          </label>
        ))}
      </fieldset>
    </section>
  )
}
