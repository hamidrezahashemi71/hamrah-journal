import { useEffect, useEffectEvent, useState } from 'react'

import { LESSON_TRIGGER_CODES, TRIGGER_LABELS } from '../../../shared/lessons/triggers.ts'
import { LESSON_STATUSES, type Lesson, type LessonStatus } from '../../../shared/schemas/lesson.ts'
import type { LessonTagsView } from '../../../shared/schemas/lesson-tag.ts'
import { tagLabel, type Tag } from '../../../shared/schemas/tag.ts'
import { useErrorText, useLanguage, useWords } from '../../app/locale/useWords.ts'
import { useLanding } from '../../app/useLanding.ts'
import { useResource } from '../../app/useResource.ts'
import { Button, ChipGroup, Select, Skeleton, TextInput, Toolbar, useToast } from '../../design/index.ts'
import { isBareKey, isTypingIn, NEW_CARD_KEY } from '../cards/keymap.ts'
import { useFlashTarget } from '../position-feed/index.ts'
import type { ImportOutcome } from './api.ts'
import { listLessons, readLessonTags, setLessonStatus } from './api.ts'
import { filterLessons, landingOn, mentorCounts, NO_FILTER, type LessonFilter, type TriggerFilter } from './filter.ts'
import { ImportDialog, ImportLines, useLessonImport } from './ImportDialog.tsx'
import { useLessonForm } from './LessonFormHost.tsx'
import { LessonRow } from './LessonRow.tsx'
import { filterTagGroups, tagIdsOf, tagsOfIds } from './lessonTags.ts'
import { LessonTagMenu } from './LessonTagMenu.tsx'
import { LESSONS_WORDS } from './locale/index.ts'
import { SEED_COUNT, SEED_FILES } from './seeds.ts'
import styles from './Lessons.module.css'
import type { TipCounts } from '../../../shared/tips/wire.ts'
import { readTipCounts } from '../tips/api.ts'
import { TipCountsLine } from '../tips/ReviewTips.tsx'

/**
 * **«درس‌ها» — the lesson library** (MENTOR-1A, spec §5 "Lessons page"; D-918; `#/lessons`). The journal's one library:
 * every lesson not deleted, newest first; mentor chips with their counts, words, a trigger and a status, all at once
 * (`filter.ts`). «درس جدید» — and bare `N`, the journal's "new" (UX rule 2; Ctrl+K is «جست‌وجو»'s since D-1177, `keymap.ts`) —
 * opens the one form (`LessonFormHost`). Empty, it says what to do next and brings the suggested lessons in one press.
 * Re-read after every lesson write, wherever it was made (`refetch: 'on-day-change'`, D-845). His tags on the lessons
 * (TAG-2, D-1084): any account's, read beside the library — an account switch changes nothing here. `lesson`: the row a
 * search lands on (SEARCH-1 commit 4, D-1178).
 */
export function LessonsPage({ lesson }: { lesson: string | null }) {
  const words = useWords(LESSONS_WORDS)
  const forms = useLessonForm()
  const lessons = useResource(listLessons, [], { refetch: 'on-day-change' })
  const counts = useResource(readTipCounts, [], { refetch: 'on-day-change' }) // MENTOR-1B: the week's tips, each row's
  const tags = useResource(readLessonTags, [], { refetch: 'on-day-change' }) // TAG-2: every account's tags, each lesson's
  const [importing, setImporting] = useState<{ readonly initial: ImportOutcome | null } | null>(null)
  const seeds = useLessonImport()
  const openNew = (): void => { forms?.open({ mode: 'new' }) }
  useNewLessonKey(openNew)

  async function seedNow(): Promise<void> {
    const result = await seeds.run(SEED_FILES)
    if (result?.result === 'refused') setImporting({ initial: result })
  }

  return (
    <div className={styles.page}>
      <Toolbar title={words.title} narrow="two-rows">
        <Button variant="primary" size="sm" data-lesson-new onClick={openNew}>{words.newLesson}</Button>
        <Button variant="secondary" size="sm" data-lesson-import-open onClick={() => { setImporting({ initial: null }) }}>{words.import}</Button>
      </Toolbar>
      <div className={styles.body}>
        {lessons.error !== null ? <p className={styles.error} role="alert">{words.loadError(lessons.error)}</p>
          : lessons.data === null ? <Skeleton variant="sync-rows" label={words.title} />
          : lessons.data.length === 0 ? (
            <div className={styles.filters} data-lessons-empty>
              <p className={styles.muted}>{words.empty}</p>
              <div><Button variant="secondary" disabled={seeds.busy} data-lesson-seeds onClick={() => { void seedNow() }}>{words.seeds(SEED_COUNT)}</Button></div>
              {seeds.outcome?.result === 'refused' && <ImportLines outcome={seeds.outcome} />}
            </div>
          )
          : <><TipCountsLine counts={counts.data} /><Library lessons={lessons.data} tags={tags.data} shown={counts.data?.lessons ?? {}} land={lesson} onEdit={(lesson) => { forms?.open({ mode: 'edit', lesson }) }} /></>}
      </div>
      {importing !== null && <ImportDialog initial={importing.initial} onClose={() => { setImporting(null) }} />}
    </div>
  )
}

function Library({ lessons, tags, shown: counted, land, onEdit }: { lessons: readonly Lesson[]; tags: LessonTagsView | null; shown: TipCounts['lessons']; land: string | null; onEdit: (lesson: Lesson) => void }) {
  const words = useWords(LESSONS_WORDS)
  const language = useLanguage()
  const say = useToast()
  const errorText = useErrorText()
  const [filter, setFilter] = useState<LessonFilter>(NO_FILTER)
  const [busy, setBusy] = useState<string | null>(null)
  const set = (patch: Partial<LessonFilter>): void => { setFilter((was) => ({ ...was, ...patch })) }
  const groups = filterTagGroups(tags)
  // A tag no lesson carries any more is no choice: the filter lets it go rather than show nothing for it.
  const tag = filter.tag === 'NONE' || groups.some((group) => group.tags.some((one) => one.id === filter.tag)) ? filter.tag : null
  const shown = filterLessons(lessons, { ...filter, tag }, (id) => tagIdsOf(tags, id))
  const chips = mentorCounts(lessons, filter.status)
  const option = (one: Tag) => <option key={one.id} value={one.id}>{tagLabel(one)}</option>
  const flash = useFlashTarget('data-lesson-id')
  // A search's row lands here (D-1178): the row centred and flashed once — a filter hiding it cleared first, as a card's;
  // a lesson no longer in the library said once, as a card no longer on its day (D-1200).
  useLanding(land === null ? null : { target: land, drop: { name: 'lessons' } }, (id) => {
    const step = landingOn(id, lessons, shown)
    if (step === 'gone') {
      say({ key: 'lesson-gone', tone: 'info', text: words.lessonGone })
      return
    }
    if (step === 'unfilter') setFilter(NO_FILTER)
    flash(id)
  })

  async function status(lesson: Lesson, next: Extract<LessonStatus, 'ACTIVE' | 'ARCHIVED'>): Promise<void> {
    setBusy(lesson.id)
    try {
      await setLessonStatus(lesson.id, next)
      say({ key: `lesson-status/${lesson.id}`, tone: 'success', text: words.status[next] })
    } catch (cause: unknown) {
      say({ key: `lesson-status/${lesson.id}`, tone: 'error', text: words.status.notSaved(errorText(cause, '')) })
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <div className={styles.filters} data-lesson-filters>
        <ChipGroup name="lesson-mentor" label={words.filters.mentor} value={chips.some((chip) => chip.mentor === filter.mentor) ? filter.mentor : null}
          chips={chips.map((chip) => ({ value: chip.mentor, label: words.filters.mentorChip(chip.mentor, chip.count) }))}
          onChange={(mentor) => { set({ mentor }) }} />
        <div className={styles.filterRow}>
          <span className={styles.search}>
            <TextInput type="search" aria-label={words.filters.search} placeholder={words.filters.search} value={filter.search}
              data-lesson-search onChange={(event) => { set({ search: event.target.value }) }} />
          </span>
          <Select aria-label={words.filters.trigger} value={filter.trigger ?? ''} data-lesson-trigger-filter
            onChange={(event) => { set({ trigger: event.target.value === '' ? null : (event.target.value as TriggerFilter) }) }}>
            <option value="">{words.filters.anyTrigger}</option>
            <option value="NONE">{words.filters.noTrigger}</option>
            {LESSON_TRIGGER_CODES.map((code) => <option key={code} value={code}>{TRIGGER_LABELS[code][language]}</option>)}
          </Select>
          {groups.length > 0 && (
            <Select aria-label={words.filters.tag} value={tag ?? ''} data-lesson-tag-filter onChange={(event) => { set({ tag: event.target.value === '' ? null : event.target.value }) }}>
              <option value="">{words.filters.anyTag}</option>
              <option value="NONE">{words.filters.noTag}</option>
              {groups.length === 1 ? groups[0]?.tags.map(option) : groups.map((group) => <optgroup key={group.key} label={group.name}>{group.tags.map(option)}</optgroup>)}
            </Select>
          )}
          <ChipGroup name="lesson-status" label={words.filters.status} value={filter.status}
            chips={LESSON_STATUSES.map((value) => ({ value, label: words.statuses[value] }))} onChange={(value) => { set({ status: value }) }} />
          <span className={`${styles.count} tabular`} data-lesson-count>{words.shown(shown.length, lessons.length)}</span>
        </div>
      </div>
      {shown.length === 0 ? <p className={styles.muted}>{words.noneMatch}</p> : (
        <ul className={styles.list} data-lesson-list>
          {shown.map((lesson) => (
            <LessonRow key={lesson.id} lesson={lesson} tags={tagsOfIds(tags, tagIdsOf(tags, lesson.id))} tagMenu={<LessonTagMenu lessonId={lesson.id} view={tags} />}
              busy={busy === lesson.id} shown={counted[lesson.id]} onEdit={() => { onEdit(lesson) }} onStatus={(next) => { void status(lesson, next) }} />
          ))}
        </ul>
      )}
    </>
  )
}

/**
 * Bare `N` opens «درس جدید» on this page — never while a dialog or a list is open, a key is held with Ctrl, Alt or Meta,
 * or the caret is in a field: the day's own keymap's rules (`useCardKeymap`), which is not mounted here.
 */
function useNewLessonKey(open: () => void): void {
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (document.querySelector('dialog[open], [role="listbox"], [role="menu"]') !== null) return
    if (!isBareKey(event) || isTypingIn(document.activeElement)) return
    if (event.key !== NEW_CARD_KEY && event.key !== NEW_CARD_KEY.toUpperCase()) return
    event.preventDefault()
    open()
  })
  useEffect(() => {
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey) }
  }, [])
}
