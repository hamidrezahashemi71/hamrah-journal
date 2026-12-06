import { useContext, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'

import type { ReminderInput } from '../../../../../shared/schemas/reminder.ts'
import { useErrorText, useWords } from '../../../../app/locale/useWords.ts'
import { useToast } from '../../../../design/index.ts'
import { sameNoteText, spelled } from '../../../note-editor/autosave.ts'
import type { NoteText } from '../../../note-editor/doc.ts'
import { sealNote } from '../../../note-editor/api.ts'
import { basedOn, restoredText } from '../../../note-editor/draftText.ts'
import { NOTE_EDITOR_WORDS } from '../../../note-editor/locale/index.ts'
import { NoteEditor, type NoteEditorHandle } from '../../../note-editor/NoteEditor.tsx'
import { EditorSessionContext } from '../../../note-editor/session.ts'
import { useAutosave } from '../../../note-editor/useAutosave.ts'
import { draftFromValues, draftOf, draftValuesOf, inputOf, sameDraft, type DraftProblem } from '../../../reminders/draft.ts'
import { askOnce, pageNotifications, permissionOf } from '../../../reminders/notifier.ts'
import { ReminderFields } from '../../../reminders/ReminderFields.tsx'
import { useReminders } from '../../../reminders/RemindersProvider.tsx'
import { AuthorField } from '../../author/AuthorField.tsx'
import { useAuthor } from '../../author/useAuthor.ts'
import { CardFormFrame } from '../../CardFormFrame.tsx'
import { useCardFormSupply } from '../../CardFormSupply.ts'
import { draftKey as draftKeyOf, draftSlot } from '../../draft.ts'
import { CARDS_WORDS } from '../../locale/index.ts'
import { SmallWindowOrderContext } from '../../smallWindow.ts'
import { clockTimeSeconds } from '../../time.ts'
import { FORM_LEVEL, fieldErrors } from '../../validation.ts'
import type { CardFormProps, CardPayload } from '../types.ts'
import styles from './Form.module.css'

/**
 * Anything else worth keeping about the day — **written in the journal's own editor** since NOTE-1A (the owner's NOTE-1
 * decision, his brief of 2026-11-12; D-964 … D-967): headings, lists, quote and code blocks, a direction per paragraph and
 * READ-1's marks, beside who wrote it (UX-4) and its «یادآور» (FIELD-1C), as before.
 *
 * **Three writes, two of them history.** Every interval the text is autosaved — never a history row; Ctrl+S saves and
 * stays, Ctrl+Enter saves and closes, and closing seals what autosave wrote: each of those is one row, from the text the
 * history last recorded (D-966). A new note autosaves after its first save (R4) — its draft protects it until then. The
 * draft keeps what is not yet written, as every form's does (UX rule 4); Esc asks while there is any (D-967).
 */
export function NoteForm({ card, day, definition, images, draftKey, onSubmit, onCancel }: CardFormProps) {
  const session = useContext(EditorSessionContext)
  const [opened] = useState<NoteText>(() => ({ body: card?.body ?? '', body_marks: card?.body_marks ?? null, body_blocks: card?.body_blocks ?? null }))
  const [text, setText] = useState(opened)
  /** What the journal holds, as this editor last read or wrote it — autosave writes only over this (`expected`). */
  const [written, setWritten] = useState(opened)
  const [updatedAt, setUpdatedAt] = useState<string | null>(card?.updated_at ?? null)
  const unsealed = useRef(false)
  /** A save in flight: no autosave tick writes beside it (m3). */
  const saving = useRef(false)
  const supply = useCardFormSupply()
  const editor = useRef<NoteEditorHandle>(null)
  const host = useRef<HTMLDivElement>(null)
  const author = useAuthor(card)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const words = useWords(CARDS_WORDS)
  const editorWords = useWords(NOTE_EDITOR_WORDS)
  const errorText = useErrorText()
  const say = useToast()
  const reminders = useReminders()
  const existing = card === undefined ? null : reminders.ofCard(card.id)
  const [reminderBaseline] = useState(() => draftOf(existing, new Date()))
  const [reminder, setReminder] = useState(reminderBaseline)
  const [reminderProblem, setReminderProblem] = useState<DraftProblem | null>(null)
  const [permission, setPermission] = useState(() => permissionOf(pageNotifications()))
  const cardId = card?.id ?? session?.saved?.id ?? null
  const latestUpdatedAt = [updatedAt, session?.saved?.updated_at ?? null].filter((at) => at !== null).sort().at(-1) ?? null

  /** What the journal holds as this editor last wrote it — set where each write lands (N2), so the next one reads it. */
  const writtenNow = useRef(opened)
  const { status, idle } = useAutosave({
    cardId, text,
    written: () => writtenNow.current,
    paused: () => saving.current,
    onWritten: (sent, at) => { writtenNow.current = sent; setWritten(sent); setUpdatedAt(at); unsealed.current = true },
  })
  /**
   * **Where its draft lives** — the slot it opened with; a new note, once its first Ctrl+S made it a card, the card's own
   * (`data-integrity-reviewer`'s S2 and M2): its words go on being drafted, and never into the next new note's slot.
   */
  const slot = card === undefined && session?.saved != null ? draftKeyOf(supply.accountId, day, draftSlot(session.saved.id, definition.id)) : draftKey

  // The dialog asks these at the keypress and at the close (D-967, D-966): the editor's text as it is now, and the seal.
  const now = (): NoteText => editor.current?.text() ?? text
  useLayoutEffect(() => {
    if (session === null) return
    session.sync.current = () => { editor.current?.sync() }
    session.dirtyNow.current = () => !sameNoteText(now(), writtenNow.current)
    session.beforeClose.current = async () => {
      await idle()
      if (!unsealed.current || cardId === null) return true
      try {
        const sealed = await sealNote(cardId, writtenNow.current)
        unsealed.current = false
        // Changed elsewhere since (S1): nothing is written over it — every writer of the text read this one first — and
        // he is told; gone (m4): nothing to seal. Sealed: the draft is stamped with the seal's time, so it stays his (m2).
        if (sealed.outcome === 'changed') say({ key: 'note-changed', tone: 'error', text: editorWords.stopped })
        if (sealed.outcome === 'sealed') flushSync(() => { setUpdatedAt(sealed.updatedAt) })
        return true
      } catch (cause: unknown) {
        // The server unreachable, or a refusal: he is never held in the dialog for the history's sake (the re-review's
        // minor 1) — the words are in the card and the draft, and the next seal records what this one could not.
        say({ key: 'card-save', tone: 'error', text: errorText(cause, words.form.saveError) })
        return true
      }
    }
  })

  /** The reminder as the save sends it: unchanged is absent, unticked on one that exists is its end, else the reminder. */
  function reminderPart(): { reminder?: ReminderInput | null } | null {
    if (sameDraft(reminder, reminderBaseline)) return {}
    if (!reminder.on) return existing === null ? {} : { reminder: null }
    const made = inputOf(reminder, new Date())
    if ('problem' in made) {
      setReminderProblem(made.problem)
      return null
    }
    return { reminder: made.input }
  }

  function buildPayload(): CardPayload | null {
    const current = now()
    const payload = { body: current.body, ...author.columns }
    const found = fieldErrors(definition.schema, payload)
    setErrors(found)
    const part = reminderPart()
    return Object.keys(found).length === 0 && part !== null ? { ...payload, body_marks: current.body_marks, body_blocks: current.body_blocks, ...part } : null
  }

  // The marks and paragraphs the draft was written over ride with it (`based`, M1): a draft over others is not restored as its own.
  const textValues = (one: NoteText): Record<string, string> => ({ body: one.body, body_marks: spelled(one.body_marks), body_blocks: spelled(one.body_blocks), based: basedOn(written) })
  const statusLine = status.state === 'saved' ? editorWords.saved(clockTimeSeconds(latestUpdatedAt ?? '')) : status.state === 'failed' ? editorWords.failed : status.state === 'stopped' ? editorWords.stopped : null

  // In a small window the text is the main box (UX-13 item 11-1, his Q2 = B; D-1172): the frame's day and time fold to one line.
  return (
    <SmallWindowOrderContext value="text-first">
      <CardFormFrame
        card={card}
        day={day}
        definition={definition}
        {...(images !== undefined ? { images } : {})}
        {...(errors[FORM_LEVEL] !== undefined ? { formError: errors[FORM_LEVEL] } : {})}
        buildPayload={buildPayload}
        updatedAt={latestUpdatedAt}
        onSubmit={async (input, attachImages) => {
          const staying = session?.stay.current ?? false
          // Asked once, on the first save that wants the browser to notify (FIELD-1C).
          if (input.reminder?.channels.browser === true) setPermission(await askOnce(pageNotifications()))
          const sent: NoteText = { body: input.body ?? '', body_marks: input.body_marks ?? null, body_blocks: input.body_blocks ?? null }
          saving.current = true
          try {
            // After any autosave in flight, and over the text it left (S1, m3): a card that exists is saved only over what this read.
            await idle()
            await onSubmit(cardId === null ? input : { ...input, expected: writtenNow.current }, async (id, revision) => {
              // The row has landed — the screenshots follow it. A save is a seal: what it sent is what the journal holds,
              // and the history has it (D-966), whether or not the screenshots then fail (the re-review's N1: a retry is
              // then a save over this text, never refused as "changed elsewhere").
              writtenNow.current = sent
              setWritten(sent)
              unsealed.current = false
              await attachImages(id, revision)
            })
          } finally {
            saving.current = false
          }
          reminders.reload()
          return staying ? 'kept' : undefined
        }}
        onCancel={onCancel}
        // The kind's own fields, for the draft: raw strings as typed, never the parsed payload. The text's baseline is what
        // the journal now holds, so a word autosaved is no longer "unsaved" and the draft lets it go (D-967).
        draftKey={slot}
        draftValues={{ ...textValues(text), ...author.draft, ...draftValuesOf(reminder) }}
        baselineValues={{ ...textValues(written), ...author.baseline, ...draftValuesOf(reminderBaseline) }}
        onRestoreDraft={(values) => {
          const restored = restoredText(values, opened)
          setText(restored)
          editor.current?.replace(restored)
          author.restore(values)
          setReminder(draftFromValues(values, reminderBaseline))
        }}
      >
        <div ref={host} className={styles.editorHost} data-editor-room>
          <NoteEditor
            handle={editor}
            initial={text}
            label={words.fields.note}
            onChange={setText}
            onKeep={() => {
              if (session !== null) session.stay.current = true
              host.current?.closest('form')?.requestSubmit()
            }}
            full={session?.full ?? false}
            onFull={() => { session?.toggleFull() }}
            status={statusLine}
          />
          {errors.body !== undefined && <p className={styles.error} role="alert">{errors.body}</p>}
        </div>
        <AuthorField state={author} {...(errors.author_source_id !== undefined ? { error: errors.author_source_id } : {})} />
        <ReminderFields draft={reminder} onChange={(next) => { setReminder(next); setReminderProblem(null) }} problem={reminderProblem}
          permission={permission} toggle="shown" />
      </CardFormFrame>
    </SmallWindowOrderContext>
  )
}
