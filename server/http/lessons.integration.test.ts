import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import type { Lesson, LessonImportAnswer, LessonImportRefusal } from '../../shared/schemas/lesson.ts'
import { ROOT } from '../../shared/source-files.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCard } from '../repository/cards.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { INSTANT, makeAccount, makeCardOfKind, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'

/**
 * **«درس‌ها» end to end against a real database** (MENTOR-1A, D-916 … D-918): a lesson written, edited and moved by one
 * press; a deleted row never listed; promoted from a #note, an #analysis or a #result and from a reviewed day — never
 * from a #trade, a card in the bin or one that is not there; the import's drafts, its all-or-nothing refusal and its
 * skips by line — an archived draft included; and an account's own lessons counted for its delete (rule 6).
 */
const SEEDS = ['spec-seeds.md', 'smb-7-mistakes.md'].map((name) => ({ name, text: readFileSync(join(ROOT, 'shared/lessons/seeds', name), 'utf8') }))

let temp: TempDb
let ids: number
let app: ReturnType<typeof createApp>
let accountId: string

beforeEach(() => {
  temp = makeTempDb()
  ids = 0
  const newId = (): string => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`
  app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, now: () => new Date('2026-11-03T06:00:00Z'), newId })
  accountId = createAccount(temp.db, makeAccount({ id: newId() })).id
})

afterEach(() => { temp.cleanup() })

const send = (method: string, url: string, body?: unknown) =>
  app.request(url, { method, headers: { 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
const input = (over: Record<string, unknown> = {}) => ({
  text_fa: 'نفس، بعد تصمیم.', detail_fa: null, source_kind: 'OWN_JOURNAL', mentor: 'خودم', source_ref: null, triggers: ['AFTER_LOSS'],
  polarity: 'STRENGTH', pinned: false, status: 'ACTIVE', from_card_id: null, from_day_review: null, ...over,
})
const listed = async (): Promise<Lesson[]> => ((await (await send('GET', '/api/lessons')).json()) as { lessons: Lesson[] }).lessons
const card = (kind: keyof typeof CARD_KINDS) => createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS[kind], { body: 'روزهای سبز با تصمیم تمام شدند.' }), 'as-recorded')

describe('a lesson he writes', () => {
  it('is saved of no account, listed, edited, and moved from draft by one press each way', async () => {
    const created = await send('POST', '/api/lessons', input({ status: 'DRAFT' }))
    expect(created.status).toBe(201)
    const lesson = (await created.json()) as Lesson
    expect(lesson).toMatchObject({ account_id: null, status: 'DRAFT', created_at: '2026-11-03T09:30:00+03:30', deleted_at: null })
    expect(await listed()).toEqual([lesson])

    const edited = await send('PATCH', `/api/lessons/${lesson.id}`, { ...input({ status: 'DRAFT' }), from_card_id: undefined, from_day_review: undefined, text_fa: 'نفس.', pinned: true })
    expect(edited.status).toBe(200)
    expect(await edited.json()).toMatchObject({ text_fa: 'نفس.', pinned: true, status: 'DRAFT' })

    expect(await (await send('PUT', `/api/lessons/${lesson.id}/status`, { status: 'ACTIVE' })).json()).toMatchObject({ status: 'ACTIVE' })
    const second = (await (await send('POST', '/api/lessons', input({ text_fa: 'دوم', status: 'DRAFT' }))).json()) as Lesson
    expect(await (await send('PUT', `/api/lessons/${second.id}/status`, { status: 'ARCHIVED' })).json()).toMatchObject({ status: 'ARCHIVED' })
    expect((await listed()).map((one) => [one.text_fa, one.status])).toEqual([['نفس.', 'ACTIVE'], ['دوم', 'ARCHIVED']])
  })

  it('answers 404 for a lesson it does not hold — and a deleted row is never listed, nor edited', async () => {
    const lesson = (await (await send('POST', '/api/lessons', input())).json()) as Lesson
    temp.db.prepare('UPDATE lessons SET deleted_at = ? WHERE id = ?').run(INSTANT, lesson.id)
    expect(await listed()).toEqual([])
    expect((await send('PUT', `/api/lessons/${lesson.id}/status`, { status: 'ARCHIVED' })).status).toBe(404)
    expect((await send('PATCH', `/api/lessons/${lesson.id}`, { ...input(), from_card_id: undefined, from_day_review: undefined })).status).toBe(404)
  })

  it('refuses a code the registry does not hold, and a text over 280', async () => {
    expect((await send('POST', '/api/lessons', input({ triggers: ['RANDOM'] }))).status).toBe(400)
    expect((await send('POST', '/api/lessons', input({ text_fa: 'د'.repeat(281) }))).status).toBe(400)
    expect(await listed()).toEqual([])
  })
})

describe('«تبدیل به درس»', () => {
  it('carries the card it came from — a #note, an #analysis, a #result', async () => {
    for (const kind of ['NOTE', 'ANALYSIS', 'RESULT'] as const) {
      const from = card(kind)
      const answer = await send('POST', '/api/lessons', input({ text_fa: `از ${from.id}`, from_card_id: from.id }))
      expect(answer.status).toBe(201)
      expect(await answer.json()).toMatchObject({ from_card_id: from.id, from_day_review: null, account_id: null })
    }
  })

  it('carries the reviewed day it came from', async () => {
    expect(await (await send('POST', '/api/lessons', input({ from_day_review: '2026-10-20' }))).json()).toMatchObject({ from_day_review: '2026-10-20', from_card_id: null })
  })

  it('refuses a #trade, a card in the bin, a card not there, and both sources at once', async () => {
    const trade = createCard(temp.db, makeTradeCard(accountId), 'as-recorded')
    expect((await send('POST', '/api/lessons', input({ from_card_id: trade.id }))).status).toBe(400)
    const binned = card('NOTE')
    deleteCard(temp.db, binned.id, INSTANT)
    expect((await send('POST', '/api/lessons', input({ from_card_id: binned.id }))).status).toBe(400)
    expect((await send('POST', '/api/lessons', input({ from_card_id: '00000000-0000-4000-8000-000000000404' }))).status).toBe(400)
    expect((await send('POST', '/api/lessons', input({ from_card_id: card('NOTE').id, from_day_review: '2026-10-20' }))).status).toBe(400)
    expect(await listed()).toEqual([])
  })
})

describe('the import', () => {
  it('writes the two seeds as 38 drafts of no account, and a second press writes none — every one skipped by its line', async () => {
    const first = (await (await send('POST', '/api/lessons/import', { files: SEEDS })).json()) as LessonImportAnswer
    expect(first).toEqual({ imported: 38, skipped: [] })
    const lessons = await listed()
    expect(lessons).toHaveLength(38)
    expect(new Set(lessons.map((lesson) => [lesson.status, lesson.account_id, lesson.pinned].join('/')))).toEqual(new Set(['DRAFT//false']))
    expect(lessons.filter((lesson) => lesson.mentor === 'Jeff Holden (SMB)').map((lesson) => lesson.polarity).join(' ')).toBe(
      'WEAKNESS WEAKNESS STRENGTH WEAKNESS STRENGTH STRENGTH WEAKNESS WEAKNESS WEAKNESS WEAKNESS WEAKNESS STRENGTH WEAKNESS WEAKNESS STRENGTH',
    )

    // An archived draft is held too: it never comes back.
    const archived = lessons.find((lesson) => lesson.mentor === 'Toma')
    if (archived === undefined) throw new Error('the seed holds Toma')
    await send('PUT', `/api/lessons/${archived.id}/status`, { status: 'ARCHIVED' })
    const again = (await (await send('POST', '/api/lessons/import', { files: SEEDS })).json()) as LessonImportAnswer
    expect(again.imported).toBe(0)
    expect(again.skipped).toHaveLength(38)
    expect(again.skipped[0]).toEqual({ file: 'spec-seeds.md', line: 9 })
    expect(await listed()).toHaveLength(38)
  })

  it('refuses the whole press when one file has a fault — each at its line — and writes nothing', async () => {
    const bad = { name: 'mine.md', text: 'mentor: Brooks\nkind: BOOK\npolarity: STRENGTH\n- یک\n  triggers: AFTER_LOSS, BOGUS\n- دو' }
    const answer = await send('POST', '/api/lessons/import', { files: [...SEEDS, bad] })
    expect(answer.status).toBe(422)
    expect(await answer.json()).toEqual({ errors: [{ file: 'mine.md', line: 5, code: 'UNKNOWN_TRIGGER', key: 'triggers', value: 'BOGUS' }] } satisfies LessonImportRefusal)
    expect(await listed()).toEqual([])
  })
})

describe('an account’s own lessons', () => {
  it('are counted for its delete (rule 6); the journal’s are not', async () => {
    await send('POST', '/api/lessons', input())
    temp.db.prepare(
      `INSERT INTO lessons (id, account_id, text_fa, source_kind, mentor, polarity, status, created_at, updated_at)
       VALUES ('00000000-0000-4000-8000-0000000000aa', ?, 'خود حساب', 'OWN_JOURNAL', 'خودم', 'WEAKNESS', 'ACTIVE', ?, ?)`,
    ).run(accountId, INSTANT, INSTANT)
    expect(await (await send('GET', `/api/accounts/${accountId}/counts`)).json()).toMatchObject({ lessons: 1 })
  })
})
