import { isLessonTrigger, type LessonTrigger } from '../../../shared/lessons/triggers.ts'
import {
  characterCount, LESSON_DETAIL_MAX, LESSON_MENTOR_MAX, LESSON_POLARITIES, LESSON_SOURCE_KINDS, LESSON_SOURCE_REF_MAX, LESSON_TEXT_MAX,
  LessonEditSchema, type LessonImportError, type LessonImportSkip, type LessonPolarity, type LessonSourceKind,
} from '../../../shared/schemas/lesson.ts'

/**
 * **A markdown file of lessons, read** (MENTOR-1A, D-917; spec §5 "Import"). Pure: text in, lessons or refusals out.
 *
 *     mentor: Jeff Holden (SMB)          ← at the line's start: a default for every lesson after it
 *     kind: VIDEO
 *
 *     - the lesson, one line             ← a lesson
 *       source: … · T3 · HOLD            ← indented under it: this lesson only (a key given twice: the last)
 *       triggers: TRADE_COUNT_REACHED    ← codes of the registry, comma-separated; may be empty
 *       polarity: STRENGTH
 *       detail: the English original
 *
 * Blank lines and lines starting `#` are passed over; **any other line is read or refused — never skipped**. A file is
 * all or nothing: one error and no lesson of any file is returned, every error with its file and line. A code not in
 * the registry is `UNKNOWN_TRIGGER` at its line — the brief's line-numbered refusal, never a silent skip. Every lesson
 * read is a DRAFT of no account; the repository writes it so.
 */
export interface ParsedLesson {
  readonly file: string
  /** The `- ` line. */
  readonly line: number
  readonly text_fa: string
  readonly detail_fa: string | null
  readonly source_kind: LessonSourceKind
  readonly mentor: string
  readonly source_ref: string | null
  readonly triggers: readonly LessonTrigger[]
  readonly polarity: LessonPolarity
}

export type ParseResult = { readonly ok: true; readonly lessons: readonly ParsedLesson[] } | { readonly ok: false; readonly errors: readonly LessonImportError[] }

const KEYS = ['mentor', 'kind', 'polarity', 'source', 'triggers', 'detail'] as const
type Key = (typeof KEYS)[number]
const isKey = (key: string): key is Key => (KEYS as readonly string[]).includes(key)

/** A value and the line it was written on, so a refusal names the line that holds the fault. */
interface Given {
  readonly value: string
  readonly line: number
}
type Fields = Partial<Record<Key, Given>>

interface Open {
  readonly line: number
  readonly text: string
  readonly defaults: Fields
  readonly own: Fields
}

/** A line's start, as a refusal quotes it: enough to find it, never the whole of a long line. */
const quote = (line: string): string => (characterCount(line) <= 40 ? line : `${Array.from(line).slice(0, 40).join('')}…`)

export function parseLessonFile(file: string, text: string): ParseResult {
  const errors: LessonImportError[] = []
  const refuse = (line: number, code: LessonImportError['code'], key: string, value: string): void => {
    errors.push({ file, line, code, key, value })
  }
  const defaults: Fields = {}
  const opened: Open[] = []

  text.replace(/^\uFEFF/, '').split(/\r?\n/).forEach((raw, index) => {
    const line = index + 1
    if (raw.trim() === '' || raw.startsWith('#')) return
    // `- text`, or a bare `-` (refused below as a lesson with no text); `-text` and `---` are lines of no known form.
    const lesson = /^-(?: (.*))?$/.exec(raw)
    if (lesson !== null) {
      opened.push({ line, text: (lesson[1] ?? '').trim(), defaults: { ...defaults }, own: {} })
      return
    }
    const field = /^(\s*)([A-Za-z_]+):(.*)$/.exec(raw)
    if (field === null) return void refuse(line, 'UNKNOWN_LINE', '', quote(raw.trim()))
    const [, indent = '', key = '', rest = ''] = field
    if (!isKey(key)) return void refuse(line, 'UNKNOWN_LINE', key, quote(raw.trim()))
    const given = { value: rest.trim(), line }
    if (indent === '') return void (defaults[key] = given)
    const current = opened.at(-1)
    if (current === undefined) return void refuse(line, 'FIELD_WITHOUT_LESSON', key, quote(raw.trim()))
    current.own[key] = given
  })

  const lessons = opened.flatMap((open) => readLesson(file, open, refuse) ?? [])
  if (opened.length === 0 && errors.length === 0) refuse(0, 'NO_LESSONS', '', '')
  return errors.length > 0 ? { ok: false, errors } : { ok: true, lessons }
}

type Refuse = (line: number, code: LessonImportError['code'], key: string, value: string) => void

/** One lesson's fields — its own over the defaults it was written under — judged; null when one is refused. */
function readLesson(file: string, open: Open, refuseAny: Refuse): ParsedLesson | null {
  let refused = false
  const refuse: Refuse = (...why) => { refused = true; refuseAny(...why) }
  const fields: Fields = { ...open.defaults, ...open.own }
  const filled = (key: Key): Given | null => {
    const given = fields[key]
    return given === undefined || given.value === '' ? null : given
  }
  const required = (key: Key): Given | null => {
    const given = filled(key)
    if (given === null) refuse(fields[key]?.line ?? open.line, 'MISSING', key, '')
    return given
  }
  const short = (key: string, given: Given | null, max: number): string | null => {
    if (given === null) return null
    if (characterCount(given.value) > max) refuse(given.line, 'TOO_LONG', key, String(characterCount(given.value)))
    return given.value
  }

  if (open.text === '') refuse(open.line, 'MISSING', 'text', '')
  const text_fa = short('text', open.text === '' ? null : { value: open.text, line: open.line }, LESSON_TEXT_MAX)
  const mentor = short('mentor', required('mentor'), LESSON_MENTOR_MAX)
  const source_ref = short('source', filled('source'), LESSON_SOURCE_REF_MAX)
  const detail_fa = short('detail', filled('detail'), LESSON_DETAIL_MAX)
  const source_kind = known('kind', required('kind'), LESSON_SOURCE_KINDS, refuse)
  const polarity = known('polarity', required('polarity'), LESSON_POLARITIES, refuse)
  const triggers = triggersOf(fields.triggers, refuse)
  if (refused || text_fa === null || mentor === null || source_kind === null || polarity === null || triggers === null) return null

  const lesson: ParsedLesson = { file, line: open.line, text_fa, detail_fa, source_kind, mentor, source_ref, triggers, polarity }
  // The schema every write passes, as a last word: a character no rule above names (a NUL) is refused here, at the
  // lesson's line, rather than by the database after the import began.
  const checked = LessonEditSchema.safeParse({ text_fa, detail_fa, source_kind, mentor, source_ref, triggers, polarity, status: 'DRAFT', pinned: false })
  if (!checked.success) {
    refuse(open.line, 'UNKNOWN_VALUE', String(checked.error.issues[0]?.path[0] ?? ''), '')
    return null
  }
  return lesson
}

function known<Value extends string>(key: Key, given: Given | null, values: readonly Value[], refuse: Refuse): Value | null {
  if (given === null) return null
  const value = values.find((one) => one === given.value)
  if (value === undefined) refuse(given.line, 'UNKNOWN_VALUE', key, quote(given.value))
  return value ?? null
}

/** The comma-separated codes, each once in its first place; every one not in the registry refused at its line. */
function triggersOf(given: Given | undefined, refuse: Refuse): LessonTrigger[] | null {
  if (given === undefined) return []
  const codes = given.value.split(',').map((code) => code.trim()).filter((code) => code !== '')
  const unknown = codes.filter((code) => !isLessonTrigger(code))
  for (const code of unknown) refuse(given.line, 'UNKNOWN_TRIGGER', 'triggers', quote(code))
  return unknown.length > 0 ? null : [...new Set(codes.filter(isLessonTrigger))]
}

/** Every file read; all of them refused together when any one is. */
export function parseLessonFiles(files: readonly { readonly name: string; readonly text: string }[]): ParseResult {
  const results = files.map((file) => parseLessonFile(file.name, file.text))
  const errors = results.flatMap((result) => (result.ok ? [] : result.errors))
  return errors.length > 0 ? { ok: false, errors } : { ok: true, lessons: results.flatMap((result) => (result.ok ? result.lessons : [])) }
}

/**
 * **What an import writes, and what it leaves out** — a lesson whose text the library already holds (any status but
 * deleted: an archived draft never comes back) or an earlier line of the same import holds is skipped, and said by its
 * file and line. Compared exactly: two texts that differ by a character are two lessons.
 */
export function importPlan(lessons: readonly ParsedLesson[], held: ReadonlySet<string>): { readonly drafts: readonly ParsedLesson[]; readonly skipped: readonly LessonImportSkip[] } {
  const seen = new Set(held)
  const drafts: ParsedLesson[] = []
  const skipped: LessonImportSkip[] = []
  for (const lesson of lessons) {
    if (seen.has(lesson.text_fa)) skipped.push({ file: lesson.file, line: lesson.line })
    else drafts.push(lesson)
    seen.add(lesson.text_fa)
  }
  return { drafts, skipped }
}
