import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Fired } from '../../shared/live-guard/facts.ts'
import type { Account } from '../../shared/schemas/account.ts'
import { createAccount } from '../repository/accounts.ts'
import { deleteCardImage, listImagesByCard } from '../repository/card-images.ts'
import { listRevisions } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { makeAccount, makeResultCard, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createShotFiles } from './shot-files.ts'
import { createShotPass } from './shots.ts'

/**
 * **The recorder's chart pictures, attached to the cards of their deals** (5L-C, D-547) — a real temp database, a real
 * media folder, and a temp `Common\Files\HamrahJournal\shots\` as `deliver.integration.test.ts` builds its own. What is
 * proven: a picture is attached once and taken out of the folder; a second look adds nothing; an image he deletes does
 * not come back; a picture waits for its card; the other account's login is never matched; a file that is not a PNG
 * is left and nothing is written; a note is R21, said once and then removed.
 */
const LOGIN = 96_938
const OTHER_LOGIN = 53_196_379
const ENTRY_DEAL = 387_001_234
const EXIT_DEAL = 387_001_299
const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const IEND = Buffer.from([0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82])
const PNG = Buffer.concat([SIGNATURE, Buffer.from('picture bytes'), IEND])

let temp: TempDb
let common: string
let shots: string
let account: Account
let ids = 0

beforeEach(() => {
  temp = makeTempDb()
  common = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-common-'))
  // The EA has made HamrahJournal\ already; shots\ is the journal's to create.
  fs.mkdirSync(path.join(common, 'HamrahJournal'))
  shots = path.join(common, 'HamrahJournal', 'shots')
  account = createAccount(temp.db, makeAccount({ name: 'FeneFX-96938', mt5_account_number: LOGIN }))
})
afterEach(() => {
  temp.cleanup()
  fs.rmSync(common, { recursive: true, force: true })
})

function pass() {
  const writes: number[] = []
  const reports: unknown[] = []
  const look = createShotPass({
    db: temp.db, files: createShotFiles(shots), mediaRoot: temp.mediaRoot, now: () => new Date('2026-10-14T08:00:00Z'),
    newId: () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`,
    afterWrite: () => { writes.push(1) }, report: (cause) => { reports.push(cause) },
  })
  return { look: (fired: readonly Fired[] = []) => look.look({ account, login: LOGIN, fired }), writes, reports }
}
const put = (name: string, bytes: Buffer | string = PNG): void => { fs.writeFileSync(path.join(shots, name), bytes) }
const inFolder = (): string[] => fs.readdirSync(shots).sort()
const trade = () => createCard(temp.db, makeTradeCard(account.id, { mt5_ticket: `DEAL:${String(ENTRY_DEAL)}` }), { by: 'owner' })

describe('a picture becomes an ordinary image of its card', () => {
  it('is attached once, with its file under media, and taken out of the folder', () => {
    const card = trade()
    const { look, writes } = pass()
    look() // the first look creates shots\ inside the EA's folder
    put(`${String(LOGIN)}-${String(ENTRY_DEAL)}-M1-entry.png`)
    put(`${String(LOGIN)}-${String(ENTRY_DEAL)}-M5-entry.png`)

    expect(look()).toEqual([])
    const images = listImagesByCard(temp.db, card.id)
    expect(images.map((image) => image.original_name)).toEqual([`${String(LOGIN)}-${String(ENTRY_DEAL)}-M1-entry.png`, `${String(LOGIN)}-${String(ENTRY_DEAL)}-M5-entry.png`])
    expect(images.map((image) => image.sort_index)).toEqual([0, 1])
    expect(images.every((image) => image.mime_type === 'image/png' && image.thumb_path === null)).toBe(true)
    for (const image of images) expect(fs.readFileSync(path.join(temp.mediaRoot, image.file_path))).toEqual(PNG)
    expect(inFolder()).toEqual([])
    expect(writes).toHaveLength(1)

    // A second look has nothing to do.
    expect(look()).toEqual([])
    expect(listImagesByCard(temp.db, card.id)).toHaveLength(2)
  })

  /** FIELD-1E (scope-warden): a burst of pictures is one line of the card's history by «سامانه», never one line each. */
  it('writes one revision by system for the pictures one look attaches to a card, and another for the next look', () => {
    const card = trade()
    const { look } = pass()
    look()
    put(`${String(LOGIN)}-${String(ENTRY_DEAL)}-M1-entry.png`)
    put(`${String(LOGIN)}-${String(ENTRY_DEAL)}-M5-entry.png`)
    look()
    put(`${String(LOGIN)}-${String(ENTRY_DEAL)}-M1-exit.png`)
    look()
    const revisions = listRevisions(temp.db, card.id)
    expect(revisions.map((revision) => [revision.seq, revision.actor, revision.images_added.length])).toEqual([[2, 'system', 1], [1, 'system', 2], [0, 'owner', 0]])
  })

  it('goes to the #result of an exit deal by its ticket', () => {
    const result = createCard(temp.db, makeResultCard(account.id, { mt5_ticket: `DEAL:${String(EXIT_DEAL)}` }), { by: 'owner' })
    const { look } = pass()
    look()
    put(`${String(LOGIN)}-${String(EXIT_DEAL)}-M5-exit.png`)
    look()
    expect(listImagesByCard(temp.db, result.id)).toHaveLength(1)
  })

  /** The crash between the row and the removal: the shot is still there, and the card already holds it. */
  it('adds nothing for a shot whose image the card already holds, and removes the shot', () => {
    const card = trade()
    const { look } = pass()
    look()
    const name = `${String(LOGIN)}-${String(ENTRY_DEAL)}-M1-entry.png`
    put(name)
    look()
    put(name)
    look()
    expect(listImagesByCard(temp.db, card.id)).toHaveLength(1)
    expect(inFolder()).toEqual([])
  })

  it('never brings back an image he deleted', () => {
    const card = trade()
    const { look } = pass()
    look()
    put(`${String(LOGIN)}-${String(ENTRY_DEAL)}-M1-entry.png`)
    look()
    const [image] = listImagesByCard(temp.db, card.id)
    expect(deleteCardImage(temp.db, temp.mediaRoot, image?.id ?? '', { by: 'owner' }, '2026-01-01T00:00:00.000Z')).toBe(true)
    look()
    expect(listImagesByCard(temp.db, card.id)).toEqual([])
  })
})

describe('a picture with nowhere to go yet', () => {
  it('waits for its card, and is attached on the look after the card exists', () => {
    const { look } = pass()
    look()
    put(`${String(LOGIN)}-${String(ENTRY_DEAL)}-M1-entry.png`)
    look()
    expect(inFolder()).toHaveLength(1)

    const card = trade()
    look()
    expect(listImagesByCard(temp.db, card.id)).toHaveLength(1)
    expect(inFolder()).toEqual([])
  })

  it('gives nothing to a card he deleted, and keeps the shot', () => {
    const card = trade()
    deleteCard(temp.db, card.id, '2026-10-14T09:00:00+03:30')
    const { look } = pass()
    look()
    put(`${String(LOGIN)}-${String(ENTRY_DEAL)}-M1-entry.png`)
    look()
    expect(listImagesByCard(temp.db, card.id)).toEqual([])
    expect(inFolder()).toHaveLength(1)
  })

  it('is never matched to another login’s card, though the deal number is the same', () => {
    const card = trade()
    const { look } = pass()
    look()
    put(`${String(OTHER_LOGIN)}-${String(ENTRY_DEAL)}-M1-entry.png`)
    look()
    expect(listImagesByCard(temp.db, card.id)).toEqual([])
    expect(inFolder()).toHaveLength(1)
  })

  it('leaves a file that is not a PNG, writes nothing, and reports it once', () => {
    const card = trade()
    const { look, reports, writes } = pass()
    look()
    put(`${String(LOGIN)}-${String(ENTRY_DEAL)}-M1-entry.png`, 'not a picture, though long enough to be one')
    look()
    look()
    expect(listImagesByCard(temp.db, card.id)).toEqual([])
    expect(fs.readdirSync(temp.mediaRoot, { recursive: true }).filter((entry) => String(entry).endsWith('.png'))).toEqual([])
    expect(inFolder()).toHaveLength(1)
    expect(reports).toHaveLength(1)
    expect(writes).toEqual([])
  })

  /** `data-integrity-reviewer`, 5L-C: the shot is removed once attached, so a half-written one would be the only copy, cut short. */
  it('waits for a picture still being written, and takes it once it is whole', () => {
    const card = trade()
    let clock = Date.parse('2026-10-14T08:00:00Z')
    const reports: unknown[] = []
    const look = createShotPass({
      db: temp.db, files: createShotFiles(shots), mediaRoot: temp.mediaRoot, now: () => new Date(clock),
      newId: () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`, report: (cause) => { reports.push(cause) },
    })
    const once = () => look.look({ account, login: LOGIN, fired: [] })
    once()
    const name = `${String(LOGIN)}-${String(ENTRY_DEAL)}-M1-entry.png`
    put(name, Buffer.concat([SIGNATURE, Buffer.from('half of the picture')]))
    once()
    expect(listImagesByCard(temp.db, card.id)).toEqual([])
    expect(inFolder()).toEqual([name])
    expect(reports).toEqual([])

    // Still cut short a minute on: said once, still left alone.
    clock += 60_000
    once()
    clock += 5_000
    once()
    expect(reports).toHaveLength(1)
    expect(inFolder()).toEqual([name])

    put(name, PNG)
    once()
    expect(listImagesByCard(temp.db, card.id)).toHaveLength(1)
    expect(inFolder()).toEqual([])
  })

  it('creates shots\\ only inside a folder the EA made', () => {
    fs.rmSync(path.join(common, 'HamrahJournal'), { recursive: true })
    pass().look()
    expect(fs.existsSync(path.join(common, 'HamrahJournal'))).toBe(false)
  })
})

describe('a note is R21', () => {
  const NOTE = `${String(LOGIN)}-${String(ENTRY_DEAL)}-M5-entry.txt`

  it('is said once, at level 1, with what the sentence needs — and removed once its alert is stored', () => {
    const { look } = pass()
    look()
    put(NOTE, 'v1,no-chart,0,1791463627,XAUUSD,end\n')

    const alerts = look()
    expect(alerts).toEqual([{
      rule: 'R21', level: 1, subject: `DEAL:${String(ENTRY_DEAL)}`, step: 5,
      measured: { symbol: 'XAUUSD', frame: 'M5', side: 'entry', reason: 'no-chart', error: 0, deal: ENTRY_DEAL },
    }])
    expect(inFolder()).toEqual([NOTE])

    // The tick stored it: the next look finds it fired, removes the note and says nothing.
    const fired: Fired[] = [{ rule: 'R21', subject: `DEAL:${String(ENTRY_DEAL)}`, step: 5, broker_time_unix: 1_791_463_627 }]
    expect(look(fired)).toEqual([])
    expect(inFolder()).toEqual([])
  })

  it('carries MetaTrader’s error when the picture failed', () => {
    const { look } = pass()
    look()
    put(NOTE, 'v1,failed,4001,1791463627,XAUUSD,end\r\n')
    expect(look()[0]?.measured).toMatchObject({ reason: 'failed', error: 4001 })
  })

  it('leaves a note it cannot read, and says nothing from it', () => {
    const { look, reports } = pass()
    look()
    put(NOTE, 'something else')
    expect(look()).toEqual([])
    expect(inFolder()).toEqual([NOTE])
    expect(reports).toHaveLength(1)
  })
})
