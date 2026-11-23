import { useId, useMemo, useState } from 'react'

import { mentorsOf } from '../../../shared/lessons/mentors.ts'
import { LESSON_TRIGGER_CODES, TRIGGER_LABELS } from '../../../shared/lessons/triggers.ts'
import { LESSON_POLARITIES, LESSON_SOURCE_KINDS, LESSON_STATUSES, type LessonSourceKind } from '../../../shared/schemas/lesson.ts'
import { useErrorText, useLanguage, useWords } from '../../app/locale/useWords.ts'
import { useResource } from '../../app/useResource.ts'
import { Button, ChipGroup, Dialog, Field, Select, TextArea, TextInput, useToast } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { isSaveChord } from '../cards/keymap.ts'
import { TAG_WORDS, TagChipList, TagPicker } from '../tags/index.ts'
import { createLesson, editLesson, listLessons, readLessonTags } from './api.ts'
import type { LessonFormRequest } from './LessonFormHost.tsx'
import { charactersLeft, draftOf, editOf, newDraft, oneLine, sameDraft, tagIdsToSend, withTrigger, type LessonDraft } from './lessonDraft.ts'
import { sectionsFor, tagIdsOf, tagsOfIds } from './lessonTags.ts'
import { LESSONS_WORDS } from './locale/index.ts'
import styles from './Lessons.module.css'

/**
 * **The lesson form** (MENTOR-1A, spec §5 "Add lesson") — the shared `Dialog`, so Esc and × ask before dropping a change
 * (D-574) and Ctrl+Enter saves. The text is one line with a live counter of its 280; the save stays off until the boxes
 * make a lesson — a strength or a weakness is his to say, never a default. A promoted card or answer opens it with its
 * text, «خودم» and his journal as the source, and keeps that card or day as the lesson's own. A failed save keeps the
 * form open and says so in a toast (D-818). His tags (TAG-2, D-1084): the cards' chips and «…», any account's, held in
 * the draft and saved with the lesson as its whole set, in one transaction — read by the form itself as it opens, and
 * sent only when he changed them (`tagIdsToSend`), so an edit of the words never touches them.
 */
export function LessonForm({ request, onClose }: { request: LessonFormRequest; onClose: () => void }) {
  const words = useWords(LESSONS_WORDS)
  const common = useWords(COMMON_WORDS)
  const language = useLanguage()
  const say = useToast()
  const errorText = useErrorText()
  const baseline = useMemo<LessonDraft>(() => (request.mode === 'edit' ? draftOf(request.lesson) : newDraft(request.mode === 'promote' ? request.text : '')), [request])
  const [draft, setDraft] = useState(baseline)
  const [busy, setBusy] = useState(false)
  const library = useResource(listLessons, [])
  const tags = useResource(readLessonTags, [])
  const tagWords = useWords(TAG_WORDS)
  // What the lesson carries: none for a new one; an edited one's by the form's own read — unknown (null) until it lands.
  const stored = request.mode !== 'edit' ? [] : tags.data === null ? null : tagIdsOf(tags.data, request.lesson.id)
  const shownTags = draft.tagIds ?? stored ?? []
  const tagIds = tagIdsToSend(draft.tagIds, stored)
  const mentorList = useId()
  const set = (patch: Partial<LessonDraft>): void => { setDraft((was) => ({ ...was, ...patch })) }
  const left = charactersLeft(draft.text)
  const edit = editOf(draft)

  async function save(): Promise<void> {
    if (edit === null || busy) return
    setBusy(true)
    try {
      const tagsSent = tagIds === undefined ? {} : { tag_ids: tagIds }
      if (request.mode === 'edit') await editLesson(request.lesson.id, { ...edit, ...tagsSent })
      else {
        const from = request.mode === 'promote' ? request.from : null
        await createLesson({ ...edit, from_card_id: from !== null && 'card' in from ? from.card : null, from_day_review: from !== null && 'day' in from ? from.day : null, ...tagsSent })
      }
      say({ key: 'lesson-save', tone: 'success', text: words.form.saved })
      onClose()
    } catch (cause: unknown) {
      setBusy(false)
      say({ key: 'lesson-save', tone: 'error', text: words.form.notSaved(errorText(cause, '')) })
    }
  }

  const title = request.mode === 'edit' ? words.form.titleEdit : request.mode === 'promote' ? words.form.titlePromote : words.form.titleNew
  return (
    <Dialog
      open
      title={title}
      onClose={onClose}
      dirty={() => !sameDraft(draft, baseline) || tagIds !== undefined}
      onKeyDown={(event) => { if (isSaveChord(event)) void save() }}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{common.cancel}</Button>
          <Button variant="primary" disabled={edit === null || busy} data-lesson-save onClick={() => { void save() }}>{words.form.save}</Button>
        </>
      }
    >
      <div className={styles.form} data-lesson-form={request.mode}>
        {request.mode === 'promote' && (
          <p className={styles.source} data-lesson-from>{'card' in request.from ? words.form.fromCard : words.form.fromReview(request.from.day)}</p>
        )}
        <Field label={words.form.text} note={<span className={left < 0 ? styles.over : undefined} data-lesson-left={left}>{words.form.left(left)}</span>}>
          {({ id, describedBy }) => (
            <TextArea
              id={id} aria-describedby={describedBy} invalid={left < 0} value={draft.text} data-lesson-text
              onChange={(event) => { set({ text: oneLine(event.target.value) }) }}
              // One line: Enter alone adds nothing; Ctrl+Enter saves (the dialog's).
              onKeyDown={(event) => { if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey) event.preventDefault() }}
            />
          )}
        </Field>
        <Field label={words.form.detail}>
          {({ id, describedBy }) => <TextArea id={id} aria-describedby={describedBy} rows={2} value={draft.detail} onChange={(event) => { set({ detail: event.target.value }) }} />}
        </Field>
        <div className={styles.pair}>
          <Field label={words.form.mentor}>
            {({ id, describedBy }) => <TextInput id={id} aria-describedby={describedBy} list={mentorList} value={draft.mentor} data-lesson-mentor onChange={(event) => { set({ mentor: event.target.value }) }} />}
          </Field>
          <datalist id={mentorList}>{mentorsOf(library.data ?? []).map((mentor) => <option key={mentor} value={mentor} />)}</datalist>
          <Field label={words.form.sourceKind}>
            {({ id, describedBy }) => (
              <Select id={id} aria-describedby={describedBy} value={draft.sourceKind} onChange={(event) => { set({ sourceKind: event.target.value as LessonSourceKind }) }}>
                {LESSON_SOURCE_KINDS.map((kind) => <option key={kind} value={kind}>{words.sourceKinds[kind]}</option>)}
              </Select>
            )}
          </Field>
        </div>
        <Field label={words.form.sourceRef} hint={words.form.sourceRefHint}>
          {({ id, describedBy }) => <TextInput id={id} aria-describedby={describedBy} value={draft.sourceRef} onChange={(event) => { set({ sourceRef: event.target.value }) }} />}
        </Field>
        <fieldset className={styles.ticks}>
          <legend className={styles.legend}>{words.form.triggers}</legend>
          {LESSON_TRIGGER_CODES.map((code) => (
            <label key={code} className={styles.tick}>
              <input type="checkbox" checked={draft.triggers.includes(code)} data-lesson-trigger={code}
                onChange={(event) => { set({ triggers: withTrigger(draft.triggers, code, event.target.checked) }) }} />
              {TRIGGER_LABELS[code][language]}
            </label>
          ))}
        </fieldset>
        <Field label={words.form.tags}>
          {() => (tags.data === null ? (tags.error === null ? null : <p className={styles.muted} role="alert">{tagWords.loadError}</p>) : (
            <div className={styles.tagField} data-lesson-form-tags>
              <TagChipList tags={tagsOfIds(tags.data, shownTags)} of="lesson" />
              <TagPicker label={words.form.tags} sections={sectionsFor(tags.data, shownTags, tagWords.menuTags)} carried={shownTags} onChange={(next) => { set({ tagIds: next }) }} />
            </div>
          ))}
        </Field>
        <Field label={words.form.polarity} note={draft.polarity === null ? words.form.polarityMissing : undefined}>
          {() => (
            <ChipGroup name="lesson-polarity" label={words.form.polarity} value={draft.polarity}
              chips={LESSON_POLARITIES.map((polarity) => ({ value: polarity, label: words.polarities[polarity] }))}
              onChange={(polarity) => { set({ polarity }) }} />
          )}
        </Field>
        <Field label={words.form.status}>
          {() => (
            <ChipGroup name="lesson-status" label={words.form.status} value={draft.status}
              chips={LESSON_STATUSES.map((status) => ({ value: status, label: words.statuses[status] }))}
              // A status is always one of the three: pressing the pressed chip keeps it.
              onChange={(status) => { if (status !== null) set({ status }) }} />
          )}
        </Field>
        <label className={styles.tick}>
          <input type="checkbox" checked={draft.pinned} data-lesson-pinned onChange={(event) => { set({ pinned: event.target.checked }) }} />
          {words.form.pinned}
        </label>
      </div>
    </Dialog>
  )
}
