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
import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'

/**
 * **The #note editor's two writes** (NOTE-1A, the brief's item 2; D-966): autosave writes the text and never a history
 * row; the seal — his Ctrl+S, or the editor closing — is the patch, and records everything since the last seal in ONE
 * row, read from the text before the autosaves. Red-proofs, each against this file alone: `revisionBefore` dropped from
 * `updateCard` (the seal's row reads from the last autosave — red); an `appendRevision` added to `autosaveText` (red at
 * "no history"); the `expected` check dropped (the other-tab case red); `refuseOtherWriting` dropped (the #plan case red).
 */
let temp: TempDb
let app: ReturnType<typeof createApp>
let ids: number
let clock: Date
const DAY = '2026-11-12'

beforeEach(() => {
  temp = makeTempDb()
  ids = 0
  clock = new Date('2026-11-12T10:00:00+03:30')
  app = createApp({
    db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot,
    now: () => clock,
    newId: () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`,
  })
})
afterEach(() => { temp.cleanup() })

const send = (method: string, url: string, body?: unknown) =>
  app.request(url, { method, ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) })
const later = (): void => { clock = new Date(clock.getTime() + 30_000) }

interface Text { body: string; body_marks: unknown; body_blocks: unknown }
const textOf = (card: Pick<Card, 'body' | 'body_marks' | 'body_blocks'>): Text => ({ body: card.body, body_marks: card.body_marks, body_blocks: card.body_blocks })
const autosave = (id: string, text: Text, expected: Text) => send('PUT', `/api/cards/${id}/autosave`, { ...text, expected })
const edits = (id: string) => listRevisions(temp.db, id).filter((revision) => revision.seq > 0)

async function aCard(kind: 'NOTE' | 'PLAN', body: string): Promise<Card> {
  const account = (await (await send('POST', '/api/accounts', { name: 'Alpari-25K', account_type: 'PROP', broker: 'Alpari', opened_on: '2026-10-01', initial_balance_minor: 2_500_000 })).json()) as { id: string }
  const response = await send('POST', '/api/cards', { account_id: account.id, kind, day: DAY, body })
  expect(response.status).toBe(201)
  return (await response.json()) as Card
}

describe('autosave and the seal', () => {
  it('autosaves the text with no history row, then one seal records the whole session in exactly one row', async () => {
    const card = await aCard('NOTE', 'Part 1')
    const first: Text = { body: 'Part 1\nThe range', body_marks: [{ start: 0, end: 6, bold: true }], body_blocks: [{ line: 0, block: 'heading' }] }
    const second: Text = { body: 'Part 1\nThe range held.', body_marks: [{ start: 0, end: 6, bold: true }], body_blocks: [{ line: 0, block: 'heading' }, { line: 1, dir: 'ltr' }] }

    later()
    const one = await autosave(card.id, first, textOf(card))
    expect(one.status).toBe(200)
    later()
    expect((await autosave(card.id, second, first)).status).toBe(200)
    const autosaved = getCard(temp.db, card.id)
    expect(autosaved === null ? null : textOf(autosaved)).toEqual(second)
    expect(autosaved?.updated_at).not.toBe(card.updated_at)
    expect(edits(card.id)).toEqual([])

    later()
    expect((await send('PATCH', `/api/cards/${card.id}`, second)).status).toBe(200)
    const rows = edits(card.id)
    expect(rows).toHaveLength(1)
    expect(rows[0]?.changes).toEqual([{ field: 'body', from: 'Part 1', to: 'Part 1\nThe range held.' }])

    // A second seal with nothing new records nothing.
    expect((await send('PATCH', `/api/cards/${card.id}`, second)).status).toBe(200)
    expect(edits(card.id)).toHaveLength(1)
  })

  it('a patch that names neither keeps his marks and paragraphs — a default hidden in the patch schema would write none (D-139)', async () => {
    const card = await aCard('NOTE', 'Title\nline')
    const text: Text = { body: 'Title\nline', body_marks: [{ start: 0, end: 5, bold: true }], body_blocks: [{ line: 0, block: 'heading' }] }
    expect((await autosave(card.id, text, textOf(card))).status).toBe(200)
    expect((await send('PATCH', `/api/cards/${card.id}`, { occurred_at: `${DAY}T11:00:00+03:30` })).status).toBe(200)
    expect(getCard(temp.db, card.id)).toMatchObject(text)
  })

  it('a seal that never came is made up by the next one, which reads from the same recorded text', async () => {
    const card = await aCard('NOTE', 'Draft.')
    expect((await autosave(card.id, { ...textOf(card), body: 'Draft. More.' }, textOf(card))).status).toBe(200)
    // The editor closed without its seal (a crash); later he opens it, writes, and saves.
    const stored = getCard(temp.db, card.id)
    if (stored === null) throw new Error('the note is gone')
    expect((await send('PATCH', `/api/cards/${card.id}`, { ...textOf(stored), body: 'Draft. More. Done.' })).status).toBe(200)
    expect(edits(card.id).map((row) => row.changes)).toEqual([[{ field: 'body', from: 'Draft.', to: 'Draft. More. Done.' }]])
  })

  it('never overwrites what it did not read: a text changed elsewhere is answered 409 and kept', async () => {
    const card = await aCard('NOTE', 'Higher low.')
    // His marks set on the read screen in another tab — the editor never saw them.
    expect((await send('PUT', `/api/cards/${card.id}/marks`, { marks: [{ start: 0, end: 6, tone: 'rust' }], body: 'Higher low.' })).status).toBe(200)
    const response = await autosave(card.id, { ...textOf(card), body: 'Higher low here.' }, textOf(card))
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ refused: 'CHANGED' })
    expect(getCard(temp.db, card.id)).toMatchObject({ body: 'Higher low.', body_marks: [{ start: 0, end: 6, tone: 'rust' }] })
  })
})

describe('the save and the seal name what they read (data-integrity-reviewer’s S1)', () => {
  it('refuses a seal over marks set on the read screen since — they are kept — and seals what is still there', async () => {
    const card = await aCard('NOTE', 'Higher low.')
    const first: Text = { ...textOf(card), body: 'Higher low here.' }
    expect((await autosave(card.id, first, textOf(card))).status).toBe(200)
    // Another tab's read screen colours his words; this editor stops typing, so no tick of its own finds out.
    expect((await send('PUT', `/api/cards/${card.id}/marks`, { marks: [{ start: 0, end: 6, tone: 'rust' }], body: 'Higher low here.' })).status).toBe(200)
    const seal = await send('PATCH', `/api/cards/${card.id}`, { ...first, expected: first })
    expect(seal.status).toBe(409)
    expect(await seal.json()).toMatchObject({ refused: 'CHANGED' })
    expect(getCard(temp.db, card.id)?.body_marks).toEqual([{ start: 0, end: 6, tone: 'rust' }])
    expect(edits(card.id)).toEqual([])

    const now = getCard(temp.db, card.id)
    if (now === null) throw new Error('the note is gone')
    expect((await send('PATCH', `/api/cards/${card.id}`, { ...textOf(now), expected: textOf(now) })).status).toBe(200)
    expect(edits(card.id)).toHaveLength(1)
  })

  it('refuses a seal over another editor’s autosave, whose words stay', async () => {
    const card = await aCard('NOTE', 'Start.')
    const a1: Text = { ...textOf(card), body: 'Start. A1' }
    const b2: Text = { ...textOf(card), body: 'Start. A1 B2' }
    expect((await autosave(card.id, a1, textOf(card))).status).toBe(200)
    expect((await autosave(card.id, b2, a1)).status).toBe(200)
    expect((await send('PATCH', `/api/cards/${card.id}`, { ...a1, expected: a1 })).status).toBe(409)
    expect(getCard(temp.db, card.id)?.body).toBe('Start. A1 B2')
  })

  it('takes `expected` from an editor kind only', async () => {
    const plan = await aCard('PLAN', 'OR-L buy')
    expect((await send('PATCH', `/api/cards/${plan.id}`, { body: 'OR-L buy', expected: { body: 'OR-L buy', body_marks: null, body_blocks: null } })).status).toBe(400)
  })

  it('reads the text a restore recorded, not an older revision of a history the file held only in part (m1)', async () => {
    const card = await aCard('NOTE', 'A')
    for (const body of ['B', 'C']) expect((await send('PATCH', `/api/cards/${card.id}`, { body })).status).toBe(200)
    const stored = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, clock).backup
    const file = path.join(stored.directory, 'journal.json')
    const journal = JSON.parse(fs.readFileSync(file, 'utf8')) as { card_revisions: { card_id: string; seq: number }[] }
    // The file holds the A → B line alone: neither the card's creation nor its last edit.
    fs.writeFileSync(file, JSON.stringify({ ...journal, card_revisions: journal.card_revisions.filter((row) => row.card_id !== card.id || row.seq === 1) }))
    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, clock, stored.name)
    later()
    expect((await send('PATCH', `/api/cards/${card.id}`, { occurred_at: `${DAY}T11:00:00+03:30` })).status).toBe(200)
    const last = listRevisions(temp.db, card.id)[0]
    expect(last?.changes.map((change) => change.field)).toEqual(['occurred_at'])
  })
})

describe('what the editor’s writes refuse', () => {
  it('autosaves no kind the editor does not write, and lets no save of one set its marks or paragraphs', async () => {
    const plan = await aCard('PLAN', 'OR-L buy')
    expect((await autosave(plan.id, { ...textOf(plan), body: 'OR-L buy now' }, textOf(plan))).status).toBe(400)
    expect((await send('PATCH', `/api/cards/${plan.id}`, { body: 'OR-L buy', body_marks: null })).status).toBe(400)
    expect((await send('PATCH', `/api/cards/${plan.id}`, { body_blocks: [{ line: 0, block: 'heading' }] })).status).toBe(400)
    expect(getCard(temp.db, plan.id)).toMatchObject({ body: 'OR-L buy', body_marks: null, body_blocks: null })
    const account = getCard(temp.db, plan.id)?.account_id
    expect((await send('POST', '/api/cards', { account_id: account, kind: 'PLAN', day: DAY, body: 'x', body_blocks: [{ line: 0, dir: 'ltr' }] })).status).toBe(400)
  })

  it('writes a #note’s marks and paragraphs with its words on create, and refuses paragraphs past the text', async () => {
    const account = (await (await send('POST', '/api/accounts', { name: 'A', account_type: 'PROP', broker: 'Alpari', opened_on: '2026-10-01', initial_balance_minor: 100_000 })).json()) as { id: string }
    const made = await send('POST', '/api/cards', { account_id: account.id, kind: 'NOTE', day: DAY, body: 'Title\nline', body_marks: [{ start: 0, end: 5, bold: true }], body_blocks: [{ line: 0, block: 'heading' }] })
    expect(made.status).toBe(201)
    const card = (await made.json()) as Card
    expect(textOf(card)).toEqual({ body: 'Title\nline', body_marks: [{ start: 0, end: 5, bold: true }], body_blocks: [{ line: 0, block: 'heading' }] })
    expect((await autosave(card.id, { ...textOf(card), body_blocks: [{ line: 2, block: 'code' }] }, textOf(card))).status).toBe(400)
    expect(getCard(temp.db, card.id)?.body_blocks).toEqual([{ line: 0, block: 'heading' }])
  })

  it('autosaves no card in the bin (404) and none of the simulator’s player (400)', async () => {
    const card = await aCard('NOTE', 'Gone soon.')
    expect((await send('DELETE', `/api/cards/${card.id}`)).status).toBe(200)
    expect((await autosave(card.id, { ...textOf(card), body: 'Gone.' }, textOf(card))).status).toBe(404)

    const mine = createAccount(temp.db, makeAccount({ name: 'Mine', account_type: 'SIM' }))
    const twin = createAccount(temp.db, makeAccount({ name: 'Twin', account_type: 'SIM' }))
    addSimPlayer(temp.db, 'SIM', { account_id: twin.id, of_account_id: mine.id, is_on: true, switched_at: '2026-10-28T05:00:00Z', created_at: '2026-10-28T05:00:00Z' })
    const id = '00000000-0000-4000-8000-00000000aaaa'
    temp.db.prepare('INSERT INTO cards (id, account_id, day, kind, occurred_at, body, created_at, updated_at, sort_index) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)')
      .run(id, twin.id, DAY, 'NOTE', `${DAY}T10:00:00+03:30`, 'Mechanical note.', `${DAY}T10:00:00+03:30`, `${DAY}T10:00:00+03:30`)
    const text: Text = { body: 'Mechanical note.', body_marks: null, body_blocks: null }
    expect((await autosave(id, { ...text, body: 'Mine now.' }, text)).status).toBe(400)
    expect(getCard(temp.db, id)?.body).toBe('Mechanical note.')
  })
})
