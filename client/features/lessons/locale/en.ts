import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'

/** A refused line's field and value, as the import's answer gives them. */
export interface Why {
  readonly key: string
  readonly value: string
}

/**
 * «درس‌ها» — the lesson library, its form, its import and «تبدیل به درس» (MENTOR-1A) — `FARSI_COPY_REVIEW.md` §111,
 * APPROVED 2026-11-03. A trigger's name is the registry's (`shared/lessons/triggers.ts`), not here. Figures are Latin.
 */
const en = {
  title: 'Lessons',
  newLesson: 'New lesson',
  import: 'Import…',
  loadError: (why: string): string => `The lessons were not read: ${why}`,
  /** The page with no lesson: what to do next (UX rule 8). */
  empty: 'No lesson yet. Write one with «New lesson» (N), or bring in the suggested lessons — they arrive as drafts for you to review.',
  seeds: (count: number): string => `Suggested lessons (${String(count)})`,
  noneMatch: 'No lesson matches these filters.',
  /** A search's address naming a lesson the library no longer holds (UX-14 item 4, D-1200) — §175 row 2, APPROVED (GATE 2's brief, 2026-12-16). */
  lessonGone: 'That lesson is no longer in the list.',
  /** How many the filters leave, of all: «12 of 38». */
  shown: (shown: number, total: number): string => `${String(shown)} of ${String(total)}`,
  filters: {
    mentor: 'Mentor',
    /** A mentor's chip: his name and how many lessons are his, in the status shown. */
    mentorChip: (name: string, count: number): string => `${name} · ${String(count)}`,
    search: 'Search the lessons',
    trigger: 'Trigger',
    anyTrigger: 'Any trigger',
    noTrigger: 'No trigger',
    /** TAG-2 — `FARSI_COPY_REVIEW.md` §147, **APPROVED 2026-11-23**: his tags, any account's (D-1084). */
    tag: 'Tag',
    anyTag: 'Any tag',
    noTag: 'No tag',
    status: 'Status',
  },
  statuses: { ACTIVE: 'Active', DRAFT: 'Draft', ARCHIVED: 'Archived' },
  sourceKinds: { MENTOR: 'Mentor', BOOK: 'Book', VIDEO: 'Video', STUDY: 'Study', OWN_JOURNAL: 'My journal', CLAUDE: 'Written by Claude' },
  polarities: { STRENGTH: 'Strength', WEAKNESS: 'Weakness' },
  row: {
    pinned: 'Pinned',
    fromCard: 'From a card',
    fromReview: (day: string): ReactNode => sentence('From the review of ', ltr(day)),
    activate: 'Make active',
    archive: 'Archive',
    edit: 'Edit the lesson',
    /** TAG-2 (§147): the row's «…», its tags ticked on and off. */
    tags: 'Tags of this lesson',
  },
  form: {
    titleNew: 'New lesson',
    titleEdit: 'Edit the lesson',
    titlePromote: 'Make it a lesson',
    text: 'The lesson, in your words',
    left: (count: number): ReactNode => sentence(ltr(String(count)), ' left'),
    detail: 'Note',
    mentor: 'Mentor',
    sourceKind: 'Kind of source',
    sourceRef: 'Source',
    sourceRefHint: 'Book and chapter, video and minute, a file or a link',
    triggers: 'When it applies',
    polarity: 'A strength or a weakness',
    polarityMissing: 'Say whether it is a strength or a weakness.',
    status: 'Status',
    pinned: 'Pinned — in the start-of-day rotation',
    /** TAG-2 (§147): the field, its chips and the same «…». */
    tags: 'Tags',
    fromCard: 'From a card — it stays its source.',
    fromReview: (day: string): ReactNode => sentence('From the review of ', ltr(day), ' — it stays its source.'),
    save: 'Save',
    saved: 'Lesson saved',
    notSaved: (why: string): string => `The lesson was not saved: ${why}`,
  },
  status: {
    ACTIVE: 'Lesson made active',
    ARCHIVED: 'Lesson archived',
    DRAFT: 'Lesson back to draft',
    notSaved: (why: string): string => `Not changed: ${why}`,
  },
  importDialog: {
    title: 'Import lessons',
    seedsHint: 'From the spec and Jeff Holden (SMB). They arrive as drafts; a lesson the library holds is left out.',
    pick: 'Choose a file…',
    format: 'A markdown file: one lesson to a «- » line, its fields indented under it.',
    imported: (imported: number, skipped: number): ReactNode =>
      sentence(ltr(String(imported)), ' imported as drafts', ...(skipped > 0 ? [' · ', ltr(String(skipped)), ' already in the library'] : [])),
    skippedIn: (file: string, lines: string): ReactNode => sentence('Left out, already there — ', ltr(file), ', lines ', ltr(lines)),
    refused: 'Nothing was imported. Fix these lines and import again:',
    at: (file: string, line: number): ReactNode => (line === 0 ? ltr(file) : sentence(ltr(file), ', line ', ltr(String(line)))),
    /** Why a line was refused — the field it is about and what the line held there (`LessonImportError`). */
    errors: {
      UNKNOWN_TRIGGER: (why: Why): ReactNode => sentence('an unknown trigger code ', ltr(why.value)),
      UNKNOWN_LINE: (why: Why): ReactNode => (why.key === '' ? sentence('a line that is neither a lesson nor a field: ', ltr(why.value)) : sentence('an unknown field ', ltr(why.key))),
      UNKNOWN_VALUE: (why: Why): ReactNode => sentence('an unknown ', ltr(why.key), ' ', ltr(why.value)),
      MISSING: (why: Why): ReactNode => sentence('no ', ltr(why.key)),
      TOO_LONG: (why: Why): ReactNode => sentence(ltr(why.key), ' is ', ltr(why.value), ' characters — too long'),
      FIELD_WITHOUT_LESSON: (why: Why): ReactNode => sentence(ltr(why.key), ' is under no lesson'),
      NO_LESSONS: (): string => 'no lesson in the file',
    },
    notRead: 'The file could not be read.',
    notImported: (why: string): string => `Not imported: ${why}`,
  },
  promote: 'Make it a lesson',
}
export default en
