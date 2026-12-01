import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { BackupSchema } from '../../shared/schemas/backup.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { createAccount } from '../repository/accounts.ts'
import { setTackPlace } from '../repository/card-tack.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard, listAllCards } from '../repository/cards.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { makeAccount, makeCard, makeCardOfKind } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0087 across a backup and a restore** (DAY-PIN-1, D-1117): two tacks come back where they stood; a file from before 0087
 * restores with none; a card in the bin that holds its old place beside a live one on it restores — a legal journal (the index is
 * partial); and two live cards on one place are refused before anything is touched, naming both.
 *
 * Red-proofs, each against this file alone: the pre-flight taken out; keyed on every card, the bin's too, or on what a page shows;
 * keyed without the day, without the account (a valid file refused), without the place; the column left out of `COLUMN_NAMES`
 * (every tack lost); the schema's default taken out (an older file refused).
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const NOW = new Date('2026-11-24T19:00:00+03:30')
const DAY = '2026-11-23'
const AT = '2026-11-23T15:00:00+03:30'

function journal() {
  const { id } = createAccount(temp.db, makeAccount())
  const note = (more: Partial<Card> = {}): Card => createCard(temp.db, makeCard(id, { kind: 'NOTE', timeframe: null, day: DAY, ...more }), BY_OWNER)
  const tacked = (place: 1 | 2, more: Partial<Card> = {}): Card => {
    const card = note(more)
    expect(setTackPlace(temp.db, card.id, place)).toBe(true)
    return card
  }
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
  return { id, note, tacked, backUp, restore }
}
const places = (): Record<string, number | null> => Object.fromEntries(listAllCards(temp.db).map((card) => [card.id, card.day_tack]))
const fileOf = (stored: { directory: string }): string => path.join(stored.directory, 'journal.json')
const cardsOf = (file: string): Record<string, unknown>[] => (JSON.parse(fs.readFileSync(file, 'utf8')) as { cards: Record<string, unknown>[] }).cards

describe('0087 across a restore', () => {
  it('brings two tacks back where they stood, each day’s its own', () => {
    const { note, tacked, backUp, restore } = journal()
    tacked(1)
    tacked(2)
    tacked(2, { day: '2026-11-24' })
    note()
    const before = listAllCards(temp.db)
    restore(backUp().name)
    expect(listAllCards(temp.db)).toEqual(before)
    expect(before.map((card) => card.day_tack).sort()).toEqual([1, 2, 2, null].sort())
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('restores two accounts that hold the same place of one day — a valid file is never refused', () => {
    const { tacked, backUp, restore } = journal()
    const first = tacked(1)
    const other = createAccount(temp.db, makeAccount({ name: 'WSF' })).id
    const second = createCard(temp.db, makeCard(other, { kind: 'NOTE', timeframe: null, day: DAY }), BY_OWNER)
    setTackPlace(temp.db, second.id, 1)
    restore(backUp().name)
    expect(places()).toEqual({ [first.id]: 1, [second.id]: 1 })
  })

  it('restores a file from before 0087 with no card tacked', () => {
    const { tacked, backUp, restore } = journal()
    tacked(1)
    const stored = backUp()
    const file = fileOf(stored)
    const json = JSON.parse(fs.readFileSync(file, 'utf8')) as { cards: Record<string, unknown>[] }
    expect(cardsOf(file)[0]).toMatchObject({ day_tack: 1 })
    const older = { ...json, cards: json.cards.map((card) => Object.fromEntries(Object.entries(card).filter(([column]) => column !== 'day_tack'))) }
    expect(BackupSchema.safeParse(older).success).toBe(true)
    fs.writeFileSync(file, JSON.stringify(older))
    restore(stored.name)
    expect(Object.values(places())).toEqual([null])
  })

  it('restores a card in the bin that holds its old place beside a live one on it', () => {
    const { tacked, backUp, restore } = journal()
    const gone = tacked(1)
    deleteCard(temp.db, gone.id, AT)
    const now = tacked(1)
    restore(backUp().name)
    expect(places()).toEqual({ [gone.id]: 1, [now.id]: 1 })
  })

  it('restores a place held by a #live whose trade is in the bin', () => {
    const { id, tacked, backUp, restore } = journal()
    const trade = createCard(temp.db, makeCardOfKind(id, CARD_KINDS.TRADE, { day: DAY }), BY_OWNER)
    const live = createCard(temp.db, makeCardOfKind(id, CARD_KINDS.LIVE, { day: DAY, live_of_card_id: trade.id, attached_to_card_id: trade.id }), { by: 'system' })
    setTackPlace(temp.db, live.id, 1)
    deleteCard(temp.db, trade.id, AT)
    const other = tacked(2)
    const stored = backUp()
    restore(stored.name)
    expect(places()).toEqual({ [trade.id]: null, [live.id]: 1, [other.id]: 2 })

    // It holds its place in a file as in the index: a card he can see on the same one is a damaged backup.
    const json = JSON.parse(fs.readFileSync(fileOf(stored), 'utf8')) as { cards: Record<string, unknown>[] }
    const damaged = { ...json, cards: json.cards.map((card) => (card.id === other.id ? { ...card, day_tack: 1 } : card)) }
    expect(BackupSchema.safeParse(damaged).success).toBe(false)
  })

  it('refuses a damaged file before anything is touched: two live cards on one place, named — and a place that is none', () => {
    const { tacked, note, backUp, restore } = journal()
    const [first, second] = [tacked(1), note()]
    const stored = backUp()
    const file = fileOf(stored)
    const json = JSON.parse(fs.readFileSync(file, 'utf8')) as { cards: Record<string, unknown>[] }
    const withPlace = (id: string, more: Record<string, unknown>) => ({ ...json, cards: json.cards.map((card) => (card.id === id ? { ...card, ...more } : card)) })
    const damaged = withPlace(second.id, { day_tack: 1 })
    const parsed = BackupSchema.safeParse(damaged)
    expect(parsed.success === false && parsed.error.issues.map((issue) => issue.message)).toEqual([
      `place 1 of ${DAY} is held by two live cards in one account (${first.id} and ${second.id}) — this backup is damaged`,
    ])
    fs.writeFileSync(file, JSON.stringify(damaged))
    const before = listAllCards(temp.db)
    expect(() => restore(stored.name)).toThrow(/is held by two live cards/)
    expect(listAllCards(temp.db)).toEqual(before)

    // The same place on another day is another place; so is the bin's row on it; a third place is none.
    expect(BackupSchema.safeParse(withPlace(second.id, { day_tack: 1, day: '2026-11-24' })).success).toBe(true)
    expect(BackupSchema.safeParse(withPlace(second.id, { day_tack: 1, deleted_at: AT })).success).toBe(true)
    expect(BackupSchema.safeParse(withPlace(second.id, { day_tack: 3 })).success).toBe(false)
  })
})
