import { useState } from 'react'

import { SESSION_IDS, type SessionId } from '../../../../shared/sessions/sessions.ts'
import { SESSION_NOTE_MAX, type SessionNoteRow } from '../../../../shared/schemas/session-notes.ts'
import { useErrorText, useWords } from '../../../app/locale/useWords.ts'
import { useResource } from '../../../app/useResource.ts'
import { Field, TextInput } from '../../../design/index.ts'
import { useDirty, useSettingsBlock } from '../../settings/CategoryForm.tsx'
import styles from '../../settings/Settings.module.css'
import { listSessionNotes, saveSessionNote } from '../api.ts'
import { SESSIONS_WORDS } from '../locale/index.ts'

type Lines = Readonly<Record<SessionId, string>>

const linesOf = (rows: readonly SessionNoteRow[]): Lines =>
  Object.fromEntries(SESSION_IDS.map((id) => [id, rows.find((row) => row.session === id)?.note ?? ''])) as Lines

/**
 * **Settings → «سشن‌ها»: his note on each trading session** (FIELD-3, D-637) — one line each, shown in the session line's
 * tooltip beside the day. Journal rows, so every backup carries them. One button saves the lines he changed; an empty
 * line removes that note. A save that fails keeps what he typed on screen (UX rule 4). Since UX-6B (D-819) in
 * Settings → «ژورنال», written by the category's «ذخیره».
 */
export function SessionNotesSection() {
  const words = useWords(SESSIONS_WORDS).settings
  const notes = useResource((signal) => listSessionNotes(signal), [])

  return (
    <section className={styles.section} aria-labelledby="session-notes-title" data-session-notes>
      <div className={styles.head}>
        <h2 className={styles.title} id="session-notes-title">{words.title}</h2>
      </div>
      <p className={styles.intro}>{words.intro}</p>
      {notes.error !== null && <p className={styles.error} role="alert">{words.loadError}</p>}
      {notes.data !== null && <NotesForm stored={linesOf(notes.data)} />}
    </section>
  )
}

function NotesForm({ stored: first }: { stored: Lines }) {
  const words = useWords(SESSIONS_WORDS)
  const [stored, setStored] = useState(first)
  const [typed, setTyped] = useState(first)
  const errorText = useErrorText()
  const trimmed = Object.fromEntries(SESSION_IDS.map((id) => [id, typed[id].trim()])) as Lines
  const { dirty, markSaved } = useDirty(trimmed)

  useSettingsBlock('session-notes', {
    dirty,
    valid: true,
    save: async () => {
      try {
        let rows: SessionNoteRow[] | null = null
        for (const id of SESSION_IDS) {
          const line = typed[id].trim()
          if (line !== stored[id]) rows = await saveSessionNote(id, line)
        }
        if (rows !== null) {
          // The boxes keep what is in them: a line typed while this went out stays, and stays unsaved.
          setStored(linesOf(rows))
          markSaved(linesOf(rows))
        }
        return { state: 'saved' }
      } catch (cause: unknown) {
        return { state: 'failed', reason: errorText(cause, words.settings.saveError) }
      }
    },
  })

  return (
    <div className={styles.form} data-session-notes-form>
      {SESSION_IDS.map((id) => (
        <Field key={id} label={words.names[id]}>
          {({ id: inputId, describedBy, invalid }) => (
            <TextInput id={inputId} aria-describedby={describedBy} invalid={invalid} dir="auto" maxLength={SESSION_NOTE_MAX} value={typed[id]}
              data-session-note={id}
              onChange={(event) => {
                setTyped({ ...typed, [id]: event.target.value })
              }} />
          )}
        </Field>
      ))}
    </div>
  )
}
