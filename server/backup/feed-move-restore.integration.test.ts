import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema } from '../../shared/schemas/backup.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { FEED_PLACE_COLUMNS } from '../../shared/schemas/feed-place.ts'
import { createAccount } from '../repository/accounts.ts'
import { setMovedTo } from '../repository/card-feed-place.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard, listAllCards } from '../repository/cards.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { makeAccount, makeCard, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0091 across a backup and a restore** (FEED-MOVE-1, D-1179): a moved card, a moved one drawn under another and a moved one in
 * the bin come back where he put them; a file from before 0091 restores with none; and a damaged place is refused before anything
 * is touched, in words, never by a raw CHECK inside the restore.
 *
 * Red-proofs, each against this file alone: the columns left out of `COLUMN_NAMES` (every place lost); the schema's default taken
 * out (an older file refused); `assertPlaceIsWhole` not asked; the whole number let through.
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const NOW = new Date('2026-11-30T19:00:00+03:30')
const DAY = '2026-11-30'
const AT = '2026-11-30T09:46:00.000Z'

function journal() {
  const { id } = createAccount(temp.db, makeAccount())
  let sequence = 0
  const note = (more: Partial<Card> = {}): Card => createCard(temp.db, makeCard(id, { kind: 'NOTE', timeframe: null, day: DAY, sort_index: ++sequence, ...more }), BY_OWNER)
  const moved = (index: number, more: Partial<Card> = {}): Card => {
    const card = note(more)
    expect(setMovedTo(temp.db, card.id, { at: AT, index })).toBe(true)
    return card
  }
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
  return { id, note, moved, backUp, restore }
}
const placesOf = (): Record<string, unknown> => Object.fromEntries(listAllCards(temp.db).map((card) => [card.id, card.moved_to_at === null ? null : [card.moved_to_at, card.moved_to_index]]))
const fileOf = (stored: { directory: string }): string => path.join(stored.directory, 'journal.json')
interface File { cards: Record<string, unknown>[] }
const readFile = (file: string): File => JSON.parse(fs.readFileSync(file, 'utf8')) as File

describe('0091 across a restore', () => {
  it('brings every moved card back where he put it — one drawn under another, one in the bin', () => {
    const { note, moved, backUp, restore } = journal()
    const [own, first] = [note(), moved(2.5)]
    const [child, gone] = [moved(-0.5, { attached_to_card_id: own.id }), moved(7.0625)]
    deleteCard(temp.db, gone.id, '2026-11-30T14:00:00+03:30')
    const before = listAllCards(temp.db)

    restore(backUp().name)

    expect(listAllCards(temp.db)).toEqual(before)
    expect(placesOf()).toEqual({ [own.id]: null, [first.id]: [AT, 2.5], [child.id]: [AT, -0.5], [gone.id]: [AT, 7.0625] })
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('restores a file from before 0091 with every card at its own time', () => {
    const { moved, backUp, restore } = journal()
    const card = moved(2.5)
    const stored = backUp()
    const file = fileOf(stored)
    const json = readFile(file)
    expect(json.cards[0]).toMatchObject({ moved_to_at: AT, moved_to_index: 2.5 })
    const older = { ...json, cards: json.cards.map((row) => Object.fromEntries(Object.entries(row).filter(([column]) => !(FEED_PLACE_COLUMNS as readonly string[]).includes(column)))) }
    expect(BackupSchema.safeParse(older).success).toBe(true)
    fs.writeFileSync(file, JSON.stringify(older))
    restore(stored.name)
    expect(placesOf()).toEqual({ [card.id]: null })
  })

  it('refuses a damaged place before anything is touched: half of one, a whole number, one past the bound, one on a #trade', () => {
    const { id, moved, backUp, restore } = journal()
    const card = moved(2.5)
    const trade = createCard(temp.db, makeTradeCard(id, { day: DAY, sort_index: 9 }), BY_OWNER)
    const stored = backUp()
    const file = fileOf(stored)
    const json = readFile(file)
    const before = listAllCards(temp.db)
    const damage: readonly [string, string, Record<string, unknown>, RegExp][] = [
      ['half', card.id, { moved_to_index: null }, /a place is an instant and an index, or neither/],
      ['the other half', card.id, { moved_to_at: null }, /a place is an instant and an index, or neither/],
      ['a whole number', card.id, { moved_to_index: 3 }, /never a whole number/],
      ['past the bound', card.id, { moved_to_index: 1e9 + 0.5 }, /moved_to_index/],
      ['not in UTC', card.id, { moved_to_at: '2026-11-30T13:16:00+03:30' }, /moved_to_at/],
      ['in another spelling', card.id, { moved_to_at: '2026-11-30T09:46:00Z' }, /written in UTC to the millisecond/],
      ['no instant at all', card.id, { moved_to_at: 'x' }, /moved_to_at/],
      ['a 25th hour', card.id, { moved_to_at: '2026-11-30T25:00:00.000Z' }, /moved_to_at/],
      ['on a #trade', trade.id, { moved_to_at: AT, moved_to_index: 2.5 }, /stands at its own time/],
    ]
    for (const [name, cardId, more, words] of damage) {
      const damaged = { ...json, cards: json.cards.map((row) => (row.id === cardId ? { ...row, ...more } : row)) }
      const parsed = BackupSchema.safeParse(damaged)
      expect(parsed.success, name).toBe(false)
      expect(JSON.stringify(parsed.error?.issues), name).toMatch(words)
      fs.writeFileSync(file, JSON.stringify(damaged))
      expect(() => restore(stored.name), name).toThrow(words)
      expect(listAllCards(temp.db), name).toEqual(before)
    }
  })
})
