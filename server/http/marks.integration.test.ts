import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import { takeBackup } from '../backup/export.ts'
import { restoreBackup } from '../backup/restore.ts'
import { createAccount } from '../repository/accounts.ts'
import { listRevisions } from '../repository/card-revisions.ts'
import { getCard } from '../repository/cards.ts'
import { addSimPlayer } from '../repository/sim-players.ts'
import { cardBefore0058 } from '../test-support/cards-before-0026.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'
import { dayMarkdown } from '../domain/day-export/markdown.ts'
import { readDayExport } from './day-export.ts'

/**
 * **His marks on a card's text, end to end** (READ-1, ruling (a): they persist — in the feed, in exports, in backups).
 * Through the route the read screen's bar calls and the patch his form sends. Red-proofs, each against this file alone:
 * `withMarksFollowing` dropped from `updateCard` (the edit case red — the marks no longer fit, the patch refused);
 * `body_marks` dropped from `COLUMN_NAMES` (the backup case red); `markedText` not called by `day.md` (the export case red);
 * the `measuredOn` check dropped from `setMarks` (the other-tab case red); the empty list kept as sent (the `[]` case red).
 * The refusals' four cases are `data-integrity-reviewer`'s pins on READ-1, lifted here.
 */
let temp: TempDb
let app: ReturnType<typeof createApp>
let ids: number
const NOW = new Date('2026-11-03T10:00:00+03:30')
const DAY = '2026-11-03'

beforeEach(() => {
  temp = makeTempDb()
  ids = 0
  app = createApp({
    db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot,
    now: () => NOW,
    newId: () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`,
  })
})
afterEach(() => { temp.cleanup() })

const send = (method: string, url: string, body?: unknown) =>
  app.request(url, { method, ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) })

/** His press on the bar: the marks, and the text he saw them on (`setMarks`' `measuredOn`). */
const mark = (card: Pick<Card, 'id' | 'body'>, marks: unknown) => send('PUT', `/api/cards/${card.id}/marks`, { marks, body: card.body })

async function aNote(body: string): Promise<{ accountId: string; card: Card }> {
  const account = (await (await send('POST', '/api/accounts', { name: 'Alpari-25K', account_type: 'PROP', broker: 'Alpari', opened_on: '2026-10-01', initial_balance_minor: 2_500_000 })).json()) as { id: string }
  const response = await send('POST', '/api/cards', { account_id: account.id, kind: 'NOTE', day: DAY, body })
  expect(response.status).toBe(201)
  return { accountId: account.id, card: (await response.json()) as Card }
}

describe('the read screen’s marks', () => {
  it('stores them as sent — not a card edit: no revision, no updated_at — and none as none', async () => {
    const { card } = await aNote('Higher low here.')
    const response = await mark(card, [{ start: 0, end: 10, bold: true }, { start: 11, end: 15, tone: 'rust' }])
    expect(await response.json()).toEqual({ body_marks: [{ start: 0, end: 10, bold: true }, { start: 11, end: 15, tone: 'rust' }] })
    expect(getCard(temp.db, card.id)?.updated_at).toBe(card.updated_at)
    expect(listRevisions(temp.db, card.id)).toHaveLength(1)
    expect(await (await mark(card, [])).json()).toEqual({ body_marks: null })
  })

  it('refuses marks that do not fit the text, or are not the stored shape, and changes nothing', async () => {
    const { card } = await aNote('Short.')
    expect((await mark(card, [{ start: 0, end: 40, bold: true }])).status).toBe(400)
    expect((await mark(card, [{ start: 0, end: 3 }])).status).toBe(400)
    expect(getCard(temp.db, card.id)?.body_marks).toBeNull()
  })

  it('follow his text when he edits it in the form — the edit’s words plain, the rest kept', async () => {
    const { card } = await aNote('Higher low. Hold to target.')
    await mark(card, [{ start: 0, end: 6, bold: true }, { start: 12, end: 26, tone: 'olive' }])
    // "H" became "A h": the capital was the edit, so "igher" keeps its bold, moved by two; the olive run moves by two.
    expect((await send('PATCH', `/api/cards/${card.id}`, { body: 'A higher low. Hold to target.' })).status).toBe(200)
    expect(getCard(temp.db, card.id)?.body_marks).toEqual([{ start: 3, end: 8, bold: true }, { start: 14, end: 28, tone: 'olive' }])
    expect((await send('PATCH', `/api/cards/${card.id}`, { body: 'Done.' })).status).toBe(200)
    expect(getCard(temp.db, card.id)?.body_marks).toBeNull()
  })

  it('are in day.md, as written emphasis', async () => {
    const { accountId, card } = await aNote('Higher low here.')
    await mark(card, [{ start: 0, end: 10, bold: true }])
    const account = { id: accountId, name: 'Alpari-25K', mt5_account_number: null, currency: 'USD' } as Parameters<typeof readDayExport>[1]
    const read = readDayExport({ db: temp.db, today: () => DAY }, account, DAY)
    expect((read === null ? '' : dayMarkdown(read.markdown)).split('\n')).toContain('**Higher low** here.')
  })

  it('come back exactly through a backup and a restore — and a file from before 0058 restores with none', async () => {
    const { card } = await aNote('Higher low here.')
    await mark(card, [{ start: 0, end: 10, bold: true, size: 'large' }])
    const stored = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
    await mark(card, null)

    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, stored.name)
    expect(getCard(temp.db, card.id)?.body_marks).toEqual([{ start: 0, end: 10, bold: true, size: 'large' }])

    const file = path.join(stored.directory, 'journal.json')
    const journal = JSON.parse(fs.readFileSync(file, 'utf8')) as { cards: object[] }
    fs.writeFileSync(file, JSON.stringify({ ...journal, cards: journal.cards.map((one) => cardBefore0058(one)) }))
    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, stored.name)
    expect(getCard(temp.db, card.id)?.body_marks).toBeNull()
  })
})

describe('what the marks route refuses, and what a restore keeps', () => {
  it('refuses marks set on a text another save has changed since — they would land on other words — and keeps what was', async () => {
    const { card } = await aNote('Higher low here.')
    expect((await mark(card, [{ start: 11, end: 15, tone: 'rust' }])).status).toBe(200)
    // Another tab's save, while the read screen still drew the old words.
    expect((await send('PATCH', `/api/cards/${card.id}`, { body: 'Lower high here.' })).status).toBe(200)
    const kept = getCard(temp.db, card.id)?.body_marks
    expect((await mark(card, [{ start: 0, end: 6, bold: true }])).status).toBe(400)
    expect(getCard(temp.db, card.id)?.body_marks).toEqual(kept)
  })

  it('marks no card in the bin (404), which keeps what it had', async () => {
    const { card } = await aNote('Higher low here.')
    expect((await mark(card, [{ start: 0, end: 6, bold: true }])).status).toBe(200)
    expect((await send('DELETE', `/api/cards/${card.id}`)).status).toBe(200)
    expect((await mark(card, [{ start: 0, end: 10, bold: true }])).status).toBe(404)
    const row = temp.db.prepare('SELECT body_marks FROM cards WHERE id = ?').get(card.id) as { body_marks: string }
    expect(JSON.parse(row.body_marks)).toEqual([{ start: 0, end: 6, bold: true }])
  })

  it('marks no card of the simulator’s player (SIM-4)', async () => {
    const mine = createAccount(temp.db, makeAccount({ name: 'Mine', account_type: 'SIM' }))
    const twin = createAccount(temp.db, makeAccount({ name: 'Twin', account_type: 'SIM' }))
    addSimPlayer(temp.db, 'SIM', { account_id: twin.id, of_account_id: mine.id, is_on: true, switched_at: '2026-10-28T05:00:00Z', created_at: '2026-10-28T05:00:00Z' })
    const id = '00000000-0000-4000-8000-00000000aaaa'
    temp.db.prepare('INSERT INTO cards (id, account_id, day, kind, occurred_at, body, created_at, updated_at, sort_index) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)')
      .run(id, twin.id, DAY, 'NOTE', `${DAY}T10:00:00+03:30`, 'Mechanical note.', `${DAY}T10:00:00+03:30`, `${DAY}T10:00:00+03:30`)
    expect((await mark({ id, body: 'Mechanical note.' }, [{ start: 0, end: 10, bold: true }])).status).toBe(400)
    expect(getCard(temp.db, id)?.body_marks).toBeNull()
  })

  it('refuses a whole backup holding a mark past its text, and restores an empty list as none', async () => {
    const { card } = await aNote('Short.')
    const stored = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
    const file = path.join(stored.directory, 'journal.json')
    const journal = JSON.parse(fs.readFileSync(file, 'utf8')) as { cards: Record<string, unknown>[] }
    const withMarks = (marks: unknown) => { fs.writeFileSync(file, JSON.stringify({ ...journal, cards: journal.cards.map((one) => (one.id === card.id ? { ...one, body_marks: marks } : one)) })) }

    withMarks([{ start: 0, end: 40, bold: true }])
    expect(() => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, stored.name)).toThrow()
    expect(getCard(temp.db, card.id)?.body).toBe('Short.')

    withMarks([])
    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, stored.name)
    expect(temp.db.prepare('SELECT body_marks FROM cards WHERE id = ?').get(card.id)).toEqual({ body_marks: null })
  })
})
