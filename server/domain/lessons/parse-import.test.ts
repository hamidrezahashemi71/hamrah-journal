import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { ROOT } from '../../../shared/source-files.ts'
import { importPlan, parseLessonFile, parseLessonFiles, type ParsedLesson } from './parse-import.ts'

/**
 * **The lesson importer's reading** (MENTOR-1A, D-917): the format, every refusal at its line, all or nothing, the
 * skip of a text already held — and the two bundled seed files read exactly as the spec and the SMB notes give them.
 */
const SEEDS = {
  spec: readFileSync(join(ROOT, 'shared/lessons/seeds/spec-seeds.md'), 'utf8'),
  smb: readFileSync(join(ROOT, 'shared/lessons/seeds/smb-7-mistakes.md'), 'utf8'),
}

const lessonsOf = (text: string): readonly ParsedLesson[] => {
  const result = parseLessonFile('f.md', text)
  if (!result.ok) throw new Error(JSON.stringify(result.errors))
  return result.lessons
}
const errorsOf = (text: string) => {
  const result = parseLessonFile('f.md', text)
  if (result.ok) throw new Error('read without a refusal')
  return result.errors
}

describe('the format', () => {
  it('reads a default for every lesson after it, and a lesson’s own field over it', () => {
    const text = [
      '# a heading is passed over', 'mentor: Brooks', 'kind: BOOK', 'polarity: STRENGTH', '',
      '- اول', '  source: chapter 3', '  triggers: PRE_SESSION, AFTER_LOSS, PRE_SESSION',
      '- دوم', '  mentor: Toma', '  kind: VIDEO', '  polarity: WEAKNESS', '  polarity: STRENGTH', '  detail: the English',
      'mentor: Claude',
      '- سوم', '  triggers:',
    ].join('\r\n')
    expect(lessonsOf(`\uFEFF${text}`)).toEqual([
      { file: 'f.md', line: 6, text_fa: 'اول', detail_fa: null, source_kind: 'BOOK', mentor: 'Brooks', source_ref: 'chapter 3', triggers: ['PRE_SESSION', 'AFTER_LOSS'], polarity: 'STRENGTH' },
      { file: 'f.md', line: 9, text_fa: 'دوم', detail_fa: 'the English', source_kind: 'VIDEO', mentor: 'Toma', source_ref: null, triggers: [], polarity: 'STRENGTH' },
      { file: 'f.md', line: 16, text_fa: 'سوم', detail_fa: null, source_kind: 'BOOK', mentor: 'Claude', source_ref: null, triggers: [], polarity: 'STRENGTH' },
    ])
  })

  it('counts a lesson’s 280 characters as code points, as the table does — an emoji is one', () => {
    const text = (n: number): string => `mentor: x\nkind: BOOK\npolarity: STRENGTH\n- ${'😀'.repeat(n)}`
    expect(lessonsOf(text(280))).toHaveLength(1)
    expect(errorsOf(text(281))).toEqual([{ file: 'f.md', line: 4, code: 'TOO_LONG', key: 'text', value: '281' }])
  })
})

describe('every refusal, at its line — and nothing read when there is one', () => {
  const head = 'mentor: Brooks\nkind: BOOK\npolarity: STRENGTH\n'

  it.each([
    ['an unknown trigger code', `${head}- a\n  triggers: AFTER_LOSS, BOGUS`, [{ line: 5, code: 'UNKNOWN_TRIGGER', key: 'triggers', value: 'BOGUS' }]],
    ['an unknown key', `${head}- a\n  status: ACTIVE`, [{ line: 5, code: 'UNKNOWN_LINE', key: 'status', value: 'status: ACTIVE' }]],
    ['a line of no known form', `${head}- a\nسلام`, [{ line: 5, code: 'UNKNOWN_LINE', key: '', value: 'سلام' }]],
    ['a rule, not a lesson', `${head}---\n- a`, [{ line: 4, code: 'UNKNOWN_LINE', key: '', value: '---' }]],
    ['an unknown kind', `${head}- a\n  kind: PODCAST`, [{ line: 5, code: 'UNKNOWN_VALUE', key: 'kind', value: 'PODCAST' }]],
    ['an unknown polarity', `${head}- a\n  polarity: WARN`, [{ line: 5, code: 'UNKNOWN_VALUE', key: 'polarity', value: 'WARN' }]],
    ['no mentor anywhere', 'kind: BOOK\npolarity: STRENGTH\n- a', [{ line: 3, code: 'MISSING', key: 'mentor', value: '' }]],
    ['an empty mentor', `${head}- a\n  mentor:`, [{ line: 5, code: 'MISSING', key: 'mentor', value: '' }]],
    ['a lesson with no text', `${head}-`, [{ line: 4, code: 'MISSING', key: 'text', value: '' }]],
    ['a mentor of 41', `${head}- a\n  mentor: ${'m'.repeat(41)}`, [{ line: 5, code: 'TOO_LONG', key: 'mentor', value: '41' }]],
    ['a field before any lesson', `${head}  source: x\n- a`, [{ line: 4, code: 'FIELD_WITHOUT_LESSON', key: 'source', value: 'source: x' }]],
    ['no lesson at all', '# only a heading\n\nmentor: Brooks', [{ line: 0, code: 'NO_LESSONS', key: '', value: '' }]],
  ])('%s', (_name, text, expected) => {
    expect(errorsOf(text)).toEqual(expected.map((error) => ({ file: 'f.md', ...error })))
  })

  it('lists every error of every file, and returns no lesson of any', () => {
    const result = parseLessonFiles([
      { name: 'good.md', text: `${head}- a` },
      { name: 'bad.md', text: `${head}- b\n  triggers: NOPE\n- c\n  kind: ZINE` },
    ])
    expect(result).toEqual({
      ok: false,
      errors: [
        { file: 'bad.md', line: 5, code: 'UNKNOWN_TRIGGER', key: 'triggers', value: 'NOPE' },
        { file: 'bad.md', line: 7, code: 'UNKNOWN_VALUE', key: 'kind', value: 'ZINE' },
      ],
    })
  })
})

describe('what an import writes and what it skips', () => {
  it('skips a text the library holds, or an earlier line holds, and says which line', () => {
    const lessons = [...lessonsOf('mentor: x\nkind: BOOK\npolarity: STRENGTH\n- a\n- b\n- a\n- c')]
    const plan = importPlan(lessons, new Set(['c']))
    expect(plan.drafts.map((lesson) => lesson.text_fa)).toEqual(['a', 'b'])
    expect(plan.skipped).toEqual([{ file: 'f.md', line: 6 }, { file: 'f.md', line: 7 }])
  })
})

describe('the bundled seeds', () => {
  it('reads the spec’s 23 — 1–18 of the 27-Oct table, 19–23 the amendment’s — with the amendment’s polarity', () => {
    const lessons = lessonsOf(SEEDS.spec)
    expect(lessons).toHaveLength(23)
    const S = 'STRENGTH'
    const W = 'WEAKNESS'
    expect(lessons.map((lesson) => lesson.polarity)).toEqual([S, S, W, W, W, W, W, W, S, S, S, S, W, S, W, S, W, W, S, S, S, S, W])
    expect(lessons.map((lesson) => lesson.mentor)).toEqual([
      'Steenbarger', 'خودم', 'Claude', 'خودم', 'خودم', 'خودم', 'Steenbarger', 'Claude', 'Brooks', 'Brooks', 'Poursamadi', 'Hougaard', 'خودم',
      'Toma', 'Toma', 'Toma', 'Toma', 'خودم', 'خودم', 'خودم', 'خودم', 'خودم', 'خودم',
    ])
    expect(lessons[21]?.triggers).toEqual(['GREEN_DAY_CLOSE', 'NEAR_DAILY_CAP', 'SECOND_LOSS_TODAY'])
    expect(lessons.filter((lesson) => lesson.triggers.includes('PLANNED_WIN'))).toHaveLength(3)
  })

  it('reads SMB’s T1–T15 for Jeff Holden (SMB): WARN a weakness, HOLD a strength, each with its trigger and its English', () => {
    const lessons = lessonsOf(SEEDS.smb)
    // The notes file's polarity word and the trigger mapped from it, T by T (reviews/MENTOR_NOTES_SMB_7mistakes.md).
    const expected = [
      ['WARN', []], ['WARN', []], ['HOLD', ['TRADE_COUNT_REACHED']], ['WARN', ['NO_PLAN_TRADE']], ['HOLD', ['AFTER_LOSS']],
      ['HOLD', ['PRE_SESSION']], ['WARN', ['PRE_SESSION']], ['WARN', ['WEEKLY_REVIEW']], ['WARN', ['PRE_SESSION']], ['WARN', ['NO_PLAN_TRADE']],
      ['WARN', []], ['HOLD', ['WEEKLY_REVIEW']], ['WARN', ['PRE_SESSION']], ['WARN', ['WEEKLY_REVIEW']], ['HOLD', ['SECOND_LOSS_TODAY', 'WEEKLY_REVIEW']],
    ] as const
    expect(lessons.map((lesson) => [lesson.source_ref, lesson.polarity, lesson.triggers])).toEqual(
      expected.map(([word, triggers], index) => [`MENTOR_NOTES_SMB_7mistakes.md · T${String(index + 1)} · ${word}`, word === 'WARN' ? 'WEAKNESS' : 'STRENGTH', triggers]),
    )
    for (const lesson of lessons) {
      expect([lesson.mentor, lesson.source_kind]).toEqual(['Jeff Holden (SMB)', 'VIDEO'])
      expect(lesson.detail_fa).toMatch(/^[A-Z][^\u0600-\u06FF]+\.$/) // the English original, whole — no Farsi in it
    }
    expect(lessons[1]?.text_fa).toBe('در معاملهٔ باز، به سود و زیان لحظه‌ای نگاه نکن.')
    expect(lessons[1]?.detail_fa).toBe('Do not look at your P&L during an active trade.')
  })

  it.each(Object.entries(SEEDS))('refuses an unknown code put into any lesson of the %s seed at that line, and reads nothing', (name, text) => {
    // The file as it is on disk — CRLF where git checked it out so (core.autocrlf), LF as written: split and join on its own.
    const eol = text.includes('\r\n') ? '\r\n' : '\n'
    const lines = text.split(eol)
    const triggerLines = lines.flatMap((line, index) => (/^ {2}triggers:/.test(line) ? [index] : []))
    expect(triggerLines.length).toBe(name === 'spec' ? 23 : 15)
    for (const index of triggerLines) {
      const broken = lines.map((line, at) => (at === index ? `${line}${line.endsWith(':') ? ' ' : ', '}BOGUS` : line)).join(eol)
      expect(parseLessonFile(`${name}.md`, broken)).toEqual({
        ok: false,
        errors: [{ file: `${name}.md`, line: index + 1, code: 'UNKNOWN_TRIGGER', key: 'triggers', value: 'BOGUS' }],
      })
    }
  })
})
