import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KIND_LIST, getCardKind } from '../../shared/card-kinds/index.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { SearchAnswerSchema, type SearchAnswer } from '../../shared/schemas/search.ts'
import type { JournalInstance } from '../../shared/sim/instance.ts'
import type { Db } from '../db/connection.ts'
import { COLUMN_NAMES } from '../repository/card-columns.ts'
import { createAccount, setAccountArchived } from '../repository/accounts.ts'
import { createCard } from '../repository/cards.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { setLessonTags } from '../repository/lesson-tags.ts'
import { createLesson } from '../repository/lessons.ts'
import { createSetup } from '../repository/setups.ts'
import { createTag, setCardTags } from '../repository/tags.ts'
import { addWaitTask, finishWaitTask, startWaitTask } from '../repository/wait-tasks.ts'
import { insertCardOfKind } from '../test-support/card-of-kind.ts'
import { makeAccount, makeCard, makeCardOfKind, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'

/**
 * **One search for the whole journal — the read, through the route** (SEARCH-1 commit 2; D-1175). `app.request()` runs the
 * real stack — the local-request guard, the validators, the one transaction. Every answer is parsed with the strict
 * `SearchAnswerSchema`: a field the answer does not declare fails the parse (D13).
 */
let temp: TempDb
let sequence = 0
const newId = (): string => `00000000-0000-4000-9000-${String(++sequence).padStart(12, '0')}`
const AT = '2026-11-20T10:00:00+03:30'

beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const appOf = (instance: JournalInstance = 'WORK', now = new Date(AT)) =>
  createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, now: () => now, newId, instance })

async function search(accountId: string, query: string, app = appOf(), headers: Record<string, string> = {}): Promise<SearchAnswer> {
  const response = await app.request(`/api/search/accounts/${accountId}?${query}`, { headers })
  expect(response.status, await response.clone().text()).toBe(200)
  return SearchAnswerSchema.parse(await response.json())
}
const q = (words: string): string => `q=${encodeURIComponent(words)}`
const ids = (answer: SearchAnswer): string[] => answer.groups.flatMap((group) => group.items.map((item) => item.id))

const account = (over: Parameters<typeof makeAccount>[0] = {}) => createAccount(temp.db, makeAccount(over))
const note = (accountId: string, body: string, over: Partial<Card> = {}): Card =>
  createCard(temp.db, makeCardOfKind(accountId, getCardKind('NOTE'), { body, ...over }), { by: 'owner' })
const setBody = (db: Db, id: string, body: string): void => { db.prepare('UPDATE cards SET body = ? WHERE id = ?').run(body, id) }
const review = (accountId: string, day: string, best: string, createdAt = AT): void => {
  temp.db.prepare(`INSERT INTO day_reviews (id, account_id, day, best, mistake, tomorrow, discipline, tomorrow_seen_at, created_at, updated_at, best_from_draft, mistake_from_draft, tomorrow_from_draft)
                   VALUES (?, ?, ?, ?, '', '', NULL, NULL, ?, ?, 0, 0, 0)`).run(testId('review'), accountId, day, best, createdAt, createdAt)
}
const lesson = (text: string, detail: string | null = null, at = AT) => createLesson(temp.db, {
  text_fa: text, detail_fa: detail, source_kind: 'MENTOR', mentor: 'Mentor', source_ref: null, triggers: [], polarity: 'STRENGTH',
  pinned: false, status: 'ACTIVE', from_card_id: null, from_day_review: null,
}, at, newId)
const tag = (accountId: string, name: string) => createTag(temp.db, accountId, newId(), { name, colour: 'gold', emoji: null }, AT)

describe('GET /api/search/accounts/:id finds', () => {
  it('a card of every kind by its words, grouped in the registry’s order', async () => {
    const mine = account()
    for (const kind of CARD_KIND_LIST) setBody(temp.db, insertCardOfKind(temp.db, mine.id, kind).id, `zircon ${kind.id}`)
    const answer = await search(mine.id, q('zircon'))
    expect(answer.groups.map((group) => [group.kind, group.total])).toEqual(CARD_KIND_LIST.map((kind) => [kind.id, 1]))
  })

  it('a card by its symbol, by its ref — with «#», in lower case — and by its tag', async () => {
    const mine = account()
    const card = createCard(temp.db, makeCard(mine.id, { body: 'Quiet morning', analysis_symbol: 'EURUSD' }), { by: 'owner' })
    const named = tag(mine.id, 'سر صبح')
    setCardTags(temp.db, card.id, [named.id], AT)
    expect(ids(await search(mine.id, q('eurusd')))).toEqual([card.id])
    const ref = card.ref ?? ''
    expect(ref).not.toBe('')
    const byRef = await search(mine.id, q(`#${ref.toLowerCase()}`))
    expect(byRef.groups[0]?.items.map((item) => [item.id, item.exact])).toEqual([[card.id, true]])
    const byTag = await search(mine.id, q('#سر_صبح'))
    expect(byTag.groups[0]?.items[0]).toMatchObject({ id: card.id, tags: ['سر صبح'] })
  })

  it('a lesson by its detail and by its tag — another account’s tag — a day review, an open task, a play by name', async () => {
    const mine = account()
    const other = account()
    const first = lesson('Wait for the retest', 'zircon detail')
    const second = lesson('Size down after a loss')
    setLessonTags(temp.db, second.id, [tag(other.id, 'Discipline').id], AT)
    review(mine.id, '2026-11-19', 'zircon held')
    const open = addWaitTask(temp.db, { title: 'zircon open task', note: '', kind: 'STUDY', minutes: 10 }, AT, newId)
    const done = addWaitTask(temp.db, { title: 'zircon done task', note: '', kind: 'STUDY', minutes: 10 }, AT, newId)
    startWaitTask(temp.db, done.id, false, new Date(AT), newId)
    finishWaitTask(temp.db, done.id, new Date(AT))
    createSetup(temp.db, 'Zircon@1', { name: 'Zircon', version: '1', description: '', own_exit_plan: 0, rr_min_hundredths: null, day_context: null, checklist: [] }, AT)

    const answer = await search(mine.id, q('zircon'))
    expect(answer.groups.map((group) => [group.of, group.items.map((item) => item.text)])).toEqual([
      ['lesson', ['Wait for the retest']],
      ['review', ['zircon held']],
      ['wait', ['zircon open task']],
      ['play', ['Zircon']],
    ])
    expect(ids(answer)).toContain(first.id)
    expect(ids(answer)).toContain(open.id)
    expect(ids(await search(mine.id, q('#discipline')))).toEqual([second.id])
  })
})

describe('GET /api/search/accounts/:id never finds', () => {
  it('a card in the bin, a #live whose trade is in the bin, a deleted lesson, another account’s card and review', async () => {
    const mine = account()
    const other = account()
    const binned = note(mine.id, 'zircon binned')
    deleteCard(temp.db, binned.id, AT)
    const trade = insertCardOfKind(temp.db, mine.id, getCardKind('TRADE'))
    const live = CARD_KIND_LIST.find((kind) => kind.liveOf !== null)
    expect(live, 'a kind that is a moment of a trade').toBeDefined()
    if (live !== undefined) setBody(temp.db, insertCardOfKind(temp.db, mine.id, live, new Map([[trade.kind, trade]])).id, 'zircon moment')
    deleteCard(temp.db, trade.id, AT)
    const gone = lesson('zircon lesson gone')
    temp.db.prepare('UPDATE lessons SET deleted_at = ? WHERE id = ?').run(AT, gone.id)
    note(other.id, 'zircon theirs')
    review(other.id, '2026-11-19', 'zircon theirs')
    const kept = note(mine.id, 'zircon kept')
    expect(ids(await search(mine.id, q('zircon')))).toEqual([kept.id])
  })

  it('anything for an account that does not exist — 404 — and reads an ARCHIVED one, as its day pages are', async () => {
    const shelved = account()
    const card = note(shelved.id, 'zircon shelved')
    setAccountArchived(temp.db, shelved.id, AT)
    expect(ids(await search(shelved.id, q('zircon')))).toEqual([card.id])
    expect((await appOf().request(`/api/search/accounts/${testId('none')}?${q('zircon')}`)).status).toBe(404)
  })
})

describe('under the simulator', () => {
  it('finds nothing after the played instant — by when it happened, was written or is filed — but every play and task', async () => {
    const played = new Date('2026-11-20T12:00:00+03:30')
    const mine = account({ account_type: 'SIM' })
    const before = note(mine.id, 'zircon before', { day: '2026-11-20', occurred_at: '2026-11-20T11:00:00+03:30', created_at: '2026-11-20T11:00:00+03:30' })
    note(mine.id, 'zircon happened later', { day: '2026-11-20', occurred_at: '2026-11-20T09:00:00Z', created_at: '2026-11-20T11:00:00+03:30' })
    note(mine.id, 'zircon written later', { day: '2026-11-19', occurred_at: '2026-11-19T11:00:00+03:30', created_at: '2026-11-20T13:00:00+03:30' })
    note(mine.id, 'zircon filed later', { day: '2026-11-21', occurred_at: '2026-11-20T11:00:00+03:30', created_at: '2026-11-20T11:00:00+03:30' })
    review(mine.id, '2026-11-20', 'zircon early', '2026-11-20T11:30:00+03:30')
    review(mine.id, '2026-11-21', 'zircon tomorrow', '2026-11-20T11:30:00+03:30')
    const old = lesson('zircon old lesson', null, '2026-11-19T10:00:00+03:30')
    lesson('zircon new lesson', null, '2026-11-20T12:30:00+03:30')
    const task = addWaitTask(temp.db, { title: 'zircon task', note: '', kind: 'STUDY', minutes: 10 }, '2026-11-21T10:00:00+03:30', newId)
    createSetup(temp.db, 'Zircon@1', { name: 'Zircon', version: '1', description: '', own_exit_plan: 0, rr_min_hundredths: null, day_context: null, checklist: [] }, '2026-11-21T10:00:00+03:30')

    const answer = await search(mine.id, q('zircon'), appOf('SIM', played))
    expect(answer.groups.map((group) => [group.of, group.items.map((item) => item.text)])).toEqual([
      ['card', ['zircon before']],
      ['lesson', ['zircon old lesson']],
      ['review', ['zircon early']],
      ['wait', ['zircon task']],
      ['play', ['Zircon']],
    ])
    expect(ids(answer)).toEqual(expect.arrayContaining([before.id, old.id, task.id, 'Zircon@1']))
    // His journal has no cut: the same journal read as WORK finds every card.
    expect((await search(mine.id, q('zircon'))).groups[0]?.total).toBe(4)
  })

  it('under the date veil reads the played day’s cards and reviews only, totals included', async () => {
    const mine = account()
    note(mine.id, 'zircon one', { day: '2026-11-19', occurred_at: '2026-11-19T10:00:00+03:30' })
    const today = note(mine.id, 'zircon two', { day: '2026-11-20', occurred_at: '2026-11-20T10:00:00+03:30' })
    review(mine.id, '2026-11-19', 'zircon review one')
    review(mine.id, '2026-11-20', 'zircon review two')
    const answer = await search(mine.id, `${q('zircon')}&day=2026-11-20`)
    expect(answer.groups.map((group) => [group.of, group.total, group.items.map((item) => item.id === today.id || item.text)])).toEqual([
      ['card', 1, [true]],
      ['review', 1, ['zircon review two']],
    ])
  })
})

describe('the read holds', () => {
  it('past SQLite’s 32,766 variables: 33,000 tagged cards, one join — 200, the newest 30 and the total', async () => {
    const mine = account()
    const template = note(mine.id, 'zircon bulk')
    const named = tag(mine.id, 'Bulk')
    const columns = COLUMN_NAMES.filter((column) => column !== 'id' && column !== 'ref')
    temp.db.exec(`WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM seq WHERE n < 32999)
      INSERT INTO cards (id, ref, ${columns.join(', ')})
      SELECT printf('00000000-0000-4000-8000-%012d', n), NULL, ${columns.map((column) => `t.${column}`).join(', ')}
        FROM seq, (SELECT * FROM cards WHERE id = '${template.id}') AS t`)
    temp.db.prepare(`INSERT INTO card_tags (card_id, tag_id, added_at) SELECT id, ?, ? FROM cards WHERE account_id = ?`).run(named.id, AT, mine.id)
    const answer = await search(mine.id, q('#bulk'))
    expect(answer.groups.map((group) => [group.total, group.items.length])).toEqual([[33_000, 30]])
  }, 60_000)

  it('newest first — cards by the instant they happened (never its text), then their place in the day; reviews by day', async () => {
    const mine = account()
    const at = (day: string, occurredAt: string, sortIndex: number, body: string): Card =>
      note(mine.id, body, { day, occurred_at: occurredAt, sort_index: sortIndex })
    // Written oldest first, so neither the insertion order nor an ascending read can pass for newest first — but the
    // two at one instant against their place in the day, so the id (made in writing order) cannot stand in for it.
    const early = at('2026-11-18', '2026-11-18T09:00:00+03:30', 0, 'zircon early')
    const second = at('2026-11-19', '2026-11-19T09:00:00+03:30', 1, 'zircon second')
    const first = at('2026-11-19', '2026-11-19T09:00:00+03:30', 0, 'zircon first')
    // 06:00 UTC is half an hour after 09:00 at +03:30 — the latest, though «06:00» sorts before «09:00» as text.
    const late = at('2026-11-19', '2026-11-19T06:00:00+00:00', 2, 'zircon late')
    review(mine.id, '2026-11-18', 'zircon review')
    review(mine.id, '2026-11-19', 'zircon review')
    const answer = await search(mine.id, q('zircon'))
    expect(answer.groups.map((group) => group.of)).toEqual(['card', 'review'])
    expect(answer.groups[0]?.items.map((item) => item.id)).toEqual([late.id, second.id, first.id, early.id])
    expect(answer.groups[1]?.items.map((item) => item.day)).toEqual(['2026-11-19', '2026-11-18'])
  })

  it('refuses what is not a query — empty, 201 characters, a malformed day, a field it does not know — with 400', async () => {
    const mine = account()
    const app = appOf()
    for (const query of ['q=', `q=${'a'.repeat(201)}`, `${q('gold')}&day=2026-13-01`, `${q('gold')}&kind=NOTE`]) {
      expect((await app.request(`/api/search/accounts/${mine.id}?${query}`)).status, query).toBe(400)
    }
    expect((await app.request(`/api/search/accounts/${mine.id}?q=${'a'.repeat(200)}`)).status).toBe(200)
  })

  it('writes nothing, and answers only his own page — another site is refused (C16)', async () => {
    const mine = account()
    note(mine.id, 'zircon')
    const changes = (): number => (temp.db.prepare('SELECT total_changes() AS n').get() as { n: number }).n
    const before = changes()
    await search(mine.id, q('zircon'))
    expect(changes(), 'the read wrote nothing').toBe(before)
    const response = await appOf().request(`/api/search/accounts/${mine.id}?${q('zircon')}`, {
      headers: { host: '127.0.0.1:8787', 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' },
    })
    expect(response.status).toBe(403)
  })
})
