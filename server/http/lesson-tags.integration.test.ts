import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Lesson } from '../../shared/schemas/lesson.ts'
import type { LessonTagsView } from '../../shared/schemas/lesson-tag.ts'
import { createAccount, setAccountArchived } from '../repository/accounts.ts'
import { countAccountChildren } from '../repository/account-child-counts.ts'
import { listAllLessonTags } from '../repository/lesson-tags.ts'
import { putBackLesson } from '../repository/lessons.ts'
import { createTag, updateTag } from '../repository/tags.ts'
import { INSTANT, makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'

/**
 * **His tags on a lesson, end to end against a real database** (TAG-2, D-1084): any account's tag on the journal's
 * lessons (his plan-mode ruling); the row's set replaced in one request, never a lesson edit; the form's save carrying
 * the set with the lesson in one transaction — left out of an edit, the tags stay; an archived tag, or a tag of an
 * archived account, taken off and never put on; and an account's delete counting the lessons that lose a tag (rule 6).
 */
let temp: TempDb
let ids: number
let app: ReturnType<typeof createApp>
let first: string
let second: string
const NOW = '2026-11-23T10:00:00.000Z'

beforeEach(() => {
  temp = makeTempDb()
  ids = 0
  const newId = (): string => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`
  app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, now: () => new Date(NOW), newId })
  first = createAccount(temp.db, makeAccount({ id: newId(), name: 'FeneFX', created_at: '2026-10-01T09:00:00+03:30' })).id
  second = createAccount(temp.db, makeAccount({ id: newId(), name: 'Alpari', mt5_account_number: 53_196_379, created_at: '2026-10-02T09:00:00+03:30' })).id
})

afterEach(() => { temp.cleanup() })

const send = (method: string, url: string, body?: unknown) =>
  app.request(url, { method, headers: { 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
const tag = (accountId: string, id: string, name: string): string => createTag(temp.db, accountId, id, { name, colour: 'teal', emoji: null }, INSTANT).id
const input = (over: Record<string, unknown> = {}) => ({
  text_fa: 'نفس، بعد تصمیم.', detail_fa: null, source_kind: 'OWN_JOURNAL', mentor: 'خودم', source_ref: null, triggers: [],
  polarity: 'STRENGTH', pinned: false, status: 'ACTIVE', from_card_id: null, from_day_review: null, ...over,
})
const lessonOf = async (over: Record<string, unknown> = {}): Promise<Lesson> => (await (await send('POST', '/api/lessons', input(over))).json()) as Lesson
const view = async (): Promise<LessonTagsView> => (await (await send('GET', '/api/lesson-tags')).json()) as LessonTagsView
const setTags = (id: string, tagIds: readonly string[]) => send('PUT', `/api/lessons/${id}/tags`, { tag_ids: tagIds })
const VIDEO = '10000000-0000-4000-8000-000000000001'
const DEEP = '10000000-0000-4000-8000-000000000002'
const PODCAST = '10000000-0000-4000-8000-000000000003'

describe('the read', () => {
  it('names the accounts that hold a tag, every tag in the journal’s order, and each live lesson’s tags', async () => {
    tag(second, PODCAST, 'پادکست')
    tag(first, VIDEO, 'ویدیو')
    tag(first, DEEP, 'تفکر عمیق')
    const lesson = await lessonOf()
    expect((await setTags(lesson.id, [PODCAST, DEEP, VIDEO])).status).toBe(200)
    putBackLesson(temp.db, { ...lesson, id: '20000000-0000-4000-8000-000000000001', text_fa: 'حذف‌شده', deleted_at: INSTANT })
    temp.db.prepare('INSERT INTO lesson_tags (lesson_id, tag_id, added_at) VALUES (?, ?, ?)').run('20000000-0000-4000-8000-000000000001', VIDEO, INSTANT)
    const read = await view()
    expect(read.accounts.map((account) => account.name)).toEqual(['FeneFX', 'Alpari'])
    expect(read.list.map((one) => one.id)).toEqual([VIDEO, DEEP, PODCAST]) // the first account's in his order, then the second's
    expect(read.by_lesson).toEqual({ [lesson.id]: [VIDEO, DEEP, PODCAST] }) // a deleted lesson's rows are kept and not read
    const third = createAccount(temp.db, makeAccount({ name: 'Empty', mt5_account_number: 1 })).id
    expect((await view()).accounts.map((account) => account.id)).not.toContain(third)
  })
})

describe('the row’s «…»: the lesson’s whole set', () => {
  it('replaces the set — any account’s tag — keeps a kept tag’s time, and never moves the lesson’s updated_at', async () => {
    tag(first, VIDEO, 'ویدیو')
    tag(second, PODCAST, 'پادکست')
    const lesson = await lessonOf()
    temp.db.prepare('UPDATE lessons SET updated_at = ? WHERE id = ?').run(INSTANT, lesson.id)
    expect(await (await setTags(lesson.id, [VIDEO, VIDEO])).json()).toEqual({ tag_ids: [VIDEO] })
    temp.db.prepare('UPDATE lesson_tags SET added_at = ? WHERE tag_id = ?').run(INSTANT, VIDEO)
    expect(await (await setTags(lesson.id, [PODCAST, VIDEO])).json()).toEqual({ tag_ids: [VIDEO, PODCAST] })
    expect(listAllLessonTags(temp.db)).toEqual([
      { lesson_id: lesson.id, tag_id: VIDEO, added_at: INSTANT },
      { lesson_id: lesson.id, tag_id: PODCAST, added_at: '2026-11-23T13:30:00+03:30' },
    ].sort((a, b) => a.tag_id.localeCompare(b.tag_id)))
    expect(await (await setTags(lesson.id, [])).json()).toEqual({ tag_ids: [] })
    expect((temp.db.prepare('SELECT updated_at FROM lessons WHERE id = ?').get(lesson.id) as { updated_at: string }).updated_at).toBe(INSTANT)
  })

  it('takes an archived tag, or a tag of an archived account, off — and never puts one on', async () => {
    tag(first, VIDEO, 'ویدیو')
    tag(second, PODCAST, 'پادکست')
    const lesson = await lessonOf()
    await setTags(lesson.id, [VIDEO, PODCAST])
    updateTag(temp.db, VIDEO, { archived: true }, INSTANT)
    setAccountArchived(temp.db, second, INSTANT)
    expect(await (await setTags(lesson.id, [VIDEO, PODCAST])).json()).toEqual({ tag_ids: [VIDEO, PODCAST] }) // carried: they stay
    expect(await (await setTags(lesson.id, [])).json()).toEqual({ tag_ids: [] })
    const archivedTag = await setTags(lesson.id, [VIDEO])
    expect(archivedTag.status).toBe(400)
    expect(await archivedTag.json()).toEqual({ error: 'The tag ویدیو is archived: restore it in Settings to put it on a lesson' })
    const archivedAccount = await setTags(lesson.id, [PODCAST])
    expect(archivedAccount.status).toBe(400)
    expect(await archivedAccount.json()).toEqual({ error: 'The tag پادکست is of an archived account: restore the account to put it on a lesson' })
    expect(listAllLessonTags(temp.db)).toEqual([])
  })

  it('refuses an id that is no tag, writing nothing, and answers 404 for a lesson that is not there or is deleted', async () => {
    tag(first, VIDEO, 'ویدیو')
    const lesson = await lessonOf()
    const unknown = await setTags(lesson.id, [VIDEO, '30000000-0000-4000-8000-000000000009'])
    expect(unknown.status).toBe(400)
    expect(listAllLessonTags(temp.db)).toEqual([])
    expect((await setTags('30000000-0000-4000-8000-000000000001', [VIDEO])).status).toBe(404)
    temp.db.prepare('UPDATE lessons SET deleted_at = ? WHERE id = ?').run(INSTANT, lesson.id)
    expect((await setTags(lesson.id, [VIDEO])).status).toBe(404)
  })
})

describe('the form’s save', () => {
  it('writes a new lesson with its tags in one transaction — a refused tag writes no lesson', async () => {
    tag(first, VIDEO, 'ویدیو')
    updateTag(temp.db, tag(first, DEEP, 'تفکر عمیق'), { archived: true }, INSTANT)
    const refused = await send('POST', '/api/lessons', input({ tag_ids: [VIDEO, DEEP] }))
    expect(refused.status).toBe(400)
    expect(temp.db.prepare('SELECT COUNT(*) AS n FROM lessons').get()).toEqual({ n: 0 })
    const made = await send('POST', '/api/lessons', input({ tag_ids: [VIDEO] }))
    expect(made.status).toBe(201)
    expect((await view()).by_lesson).toEqual({ [((await made.json()) as Lesson).id]: [VIDEO] })
  })

  it('an edit replaces the set it sends; an edit that sends none leaves the tags as they are', async () => {
    tag(first, VIDEO, 'ویدیو')
    tag(second, PODCAST, 'پادکست')
    const lesson = await lessonOf({ tag_ids: [VIDEO] })
    const edit = Object.fromEntries(Object.entries(input({ text_fa: 'نفس، سپس تصمیم.' })).filter(([key]) => key !== 'from_card_id' && key !== 'from_day_review'))
    expect((await send('PATCH', `/api/lessons/${lesson.id}`, edit)).status).toBe(200)
    expect((await view()).by_lesson).toEqual({ [lesson.id]: [VIDEO] })
    expect((await send('PATCH', `/api/lessons/${lesson.id}`, { ...edit, tag_ids: [PODCAST] })).status).toBe(200)
    expect((await view()).by_lesson).toEqual({ [lesson.id]: [PODCAST] })
    const refused = await send('PATCH', `/api/lessons/${lesson.id}`, { ...edit, text_fa: 'دیگر', tag_ids: ['30000000-0000-4000-8000-000000000009'] })
    expect(refused.status).toBe(400)
    expect(((await (await send('GET', '/api/lessons')).json()) as { lessons: Lesson[] }).lessons[0]?.text_fa).toBe('نفس، سپس تصمیم.') // the edit rolled back with it
  })
})

describe('an account’s delete (rule 6)', () => {
  it('counts the lessons that lose one of its tags — once each, deleted ones and archived tags too, never its own', async () => {
    tag(first, VIDEO, 'ویدیو')
    tag(first, DEEP, 'تفکر عمیق')
    tag(second, PODCAST, 'پادکست')
    const both = await lessonOf({ tag_ids: [VIDEO, DEEP] }) // two of its tags: one lesson
    const archivedTag = await lessonOf({ text_fa: 'دوم', tag_ids: [DEEP] })
    updateTag(temp.db, DEEP, { archived: true }, INSTANT)
    const deleted = await lessonOf({ text_fa: 'سوم', tag_ids: [VIDEO] })
    temp.db.prepare('UPDATE lessons SET deleted_at = ? WHERE id = ?').run(INSTANT, deleted.id)
    await lessonOf({ text_fa: 'چهارم', tag_ids: [PODCAST] }) // another account's tag: not this delete's
    const own = '20000000-0000-4000-8000-000000000002'
    putBackLesson(temp.db, { ...both, id: own, account_id: first, text_fa: 'خود حساب' })
    temp.db.prepare('INSERT INTO lesson_tags (lesson_id, tag_id, added_at) VALUES (?, ?, ?)').run(own, VIDEO, INSTANT)
    expect(countAccountChildren(temp.db, first)).toMatchObject({ tags: 2, lessons: 1, tagged_lessons: 3 })
    expect(countAccountChildren(temp.db, second)).toMatchObject({ tags: 1, lessons: 0, tagged_lessons: 1 })
    expect((await send('DELETE', `/api/accounts/${first}`)).status).toBe(200)
    const after = await view()
    expect(after.by_lesson).toEqual({ [Object.keys(after.by_lesson)[0] ?? '']: [PODCAST] })
    expect(temp.db.prepare('SELECT id FROM lessons WHERE id IN (?, ?, ?) ORDER BY id').all(both.id, archivedTag.id, deleted.id)).toHaveLength(3) // the lessons stay
  })
})
