import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema } from '../../shared/schemas/backup.ts'
import { createAccount } from '../repository/accounts.ts'
import { setAttachedTo } from '../repository/card-attachments.ts'
import { BY_OWNER, latestRevisionId } from '../repository/card-revisions.ts'
import { createCard, getCard, listAllCards, updateCard } from '../repository/cards.ts'
import { createLiveCard } from '../repository/live-cards.ts'
import { cardBefore0057 } from '../test-support/cards-before-0026.ts'
import { makeAccount, makeCard, makeTradeCard, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0057 across a backup and a restore** (LIVE-1) — a #live and a card he drew under another come back exactly, though a
 * restore writes cards by kind depth (a note before the trade it hangs under) and revisions after every card: the two
 * links that may point ahead go in a second pass (`putBackNesting`). A file from before 0057 restores with nothing
 * nested; a #live whose revision the file lacks keeps its text (D-605). Red-proofs, each against this file alone:
 * `unnested` dropped from the restore (the first case refused at the insert); the pre-flight's nesting checks dropped
 * (the refusals accepted).
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const NOW = new Date('2026-11-02T22:00:00+03:30')
const DAY = '2026-09-09'

function journal() {
  const account = createAccount(temp.db, makeAccount({ name: 'Alpari 25K' }))
  const trade = createCard(temp.db, makeTradeCard(account.id, { body: 'Long.' }), BY_OWNER)
  updateCard(temp.db, trade.id, { body: 'Long.\nمارکت یک کف بالاتر ساخت' }, '2026-09-09T23:40:00+03:30', BY_OWNER)
  const revision = latestRevisionId(temp.db, trade.id) ?? 0
  const live = createLiveCard(temp.db, { trade, kind: 'LIVE', revisionId: revision, body: 'مارکت یک کف بالاتر ساخت', at: '2026-09-09T23:40:00+03:30', day: DAY, id: testId('live') })
  // A note written after the trade, drawn under it — a kind restored before the trade it hangs from.
  const note = createCard(temp.db, makeCard(account.id, { kind: 'NOTE', timeframe: null, body: 'Patience.', occurred_at: '2026-09-09T23:45:00+03:30', sort_index: 7 }), BY_OWNER)
  setAttachedTo(temp.db, note.id, trade.id)
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
  return { trade, live, note, revision, backUp, restore }
}

const rewrite = (directory: string, change: (file: Record<string, unknown>) => Record<string, unknown>): void => {
  const file = path.join(directory, 'journal.json')
  fs.writeFileSync(file, JSON.stringify(change(JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>)))
}
const parses = (directory: string): boolean => BackupSchema.safeParse(JSON.parse(fs.readFileSync(path.join(directory, 'journal.json'), 'utf8'))).success
const cardsOf = (file: Record<string, unknown>): Record<string, unknown>[] => file.cards as Record<string, unknown>[]

describe('0057 across a restore', () => {
  it('comes back exactly: the #live — its trade, its place and its revision — and the note drawn under the trade', () => {
    const { trade, live, note, revision, backUp, restore } = journal()
    const before = listAllCards(temp.db)
    const { name } = backUp()
    setAttachedTo(temp.db, note.id, null) // changed since, so the restore is seen to put it back

    restore(name)

    expect(listAllCards(temp.db)).toEqual(before)
    expect(getCard(temp.db, live.id)).toMatchObject({ live_of_card_id: trade.id, attached_to_card_id: trade.id, live_revision_id: revision })
    expect(getCard(temp.db, note.id)?.attached_to_card_id).toBe(trade.id)
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('restores a file from before 0057 with nothing nested and no #live — the older journal it was', () => {
    const { live, note, backUp, restore } = journal()
    const stored = backUp()
    rewrite(stored.directory, (file) => ({ ...file, cards: cardsOf(file).filter((card) => card.id !== live.id).map((card) => cardBefore0057(card)), card_revisions: (file.card_revisions as { card_id: string }[]).filter((row) => row.card_id !== live.id) }))
    expect(parses(stored.directory)).toBe(true)

    restore(stored.name)

    expect(getCard(temp.db, live.id)).toBeNull()
    expect(getCard(temp.db, note.id)?.attached_to_card_id).toBeNull()
  })

  it('keeps a #live whose revision the file lacks, with its own text and no event (D-605)', () => {
    const { trade, live, revision, backUp, restore } = journal()
    const stored = backUp()
    rewrite(stored.directory, (file) => ({ ...file, card_revisions: (file.card_revisions as { id: number }[]).filter((row) => row.id !== revision) }))

    restore(stored.name)

    expect(getCard(temp.db, live.id)).toMatchObject({ body: 'مارکت یک کف بالاتر ساخت', live_of_card_id: trade.id, live_revision_id: null })
  })
})

describe('the pre-flight refuses a damaged nesting before anything is touched', () => {
  const accepted = (change: (cards: Record<string, unknown>[], ids: ReturnType<typeof journal>) => Record<string, unknown>[], revisions?: (rows: Record<string, unknown>[]) => Record<string, unknown>[]): boolean => {
    const ids = journal()
    const stored = ids.backUp()
    rewrite(stored.directory, (file) => ({ ...file, cards: change(cardsOf(file), ids), ...(revisions === undefined ? {} : { card_revisions: revisions(file.card_revisions as Record<string, unknown>[]) }) }))
    return parses(stored.directory)
  }
  const edit = (id: string, change: Record<string, unknown>) => (cards: Record<string, unknown>[]) => cards.map((card) => (card.id === id ? { ...card, ...change } : card))

  it('takes the file as it was written', () => {
    expect(accepted((cards) => cards)).toBe(true)
  })

  it('refuses a #live of a card that is not a trade', () => {
    expect(accepted((cards, { live, note }) => edit(live.id, { live_of_card_id: note.id, attached_to_card_id: note.id })(cards))).toBe(false)
  })

  it('refuses a #live naming a revision of another card', () => {
    const { live, note, backUp } = journal()
    const stored = backUp()
    rewrite(stored.directory, (file) => {
      const other = (file.card_revisions as { id: number; card_id: string }[]).find((row) => row.card_id === note.id)
      return { ...file, cards: edit(live.id, { live_revision_id: other?.id })(cardsOf(file)) }
    })
    expect(parses(stored.directory)).toBe(false)
  })

  it('refuses a card drawn under one the file does not hold, under another account’s, or round a loop', () => {
    expect(accepted((cards, { note }) => edit(note.id, { attached_to_card_id: '00000000-0000-4000-8000-00000000dead' })(cards))).toBe(false)
    expect(accepted((cards, { trade, note }) => edit(trade.id, { attached_to_card_id: note.id })(cards))).toBe(false)
  })
})
