import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import type { Setup, SetupInput } from '../../shared/schemas/setup.ts'
import { AI_SOURCES_BEFORE_0029, SETUPS_BEFORE_0029 } from '../../shared/settings-before-0029.ts'
import { createAccount } from '../repository/accounts.ts'
import { createAiSource, listAllAiSources, listAiSources, updateAiSource } from '../repository/ai-sources.ts'
import { createCard, getCard, listAllCards, updateCard } from '../repository/cards.ts'
import { createSetup, listAllSetups, listSetups, retireSetup, saveSetup } from '../repository/setups.ts'
import { cardBefore0029 } from '../test-support/cards-before-0026.ts'
import { INSTANT, makeAccount, makeCard, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportJournal, takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'
import { readBackupJournal, type StoredBackup } from './store.ts'

/**
 * **The setups and the AI sources across a backup and a restore** (SET-1, migration 0029; the brief's A4: "Backups and
 * restore carry the new tables; a pre-change backup still restores … keep ids stable").
 *
 * Red-proofs, each run against this file alone: the two lists left out of the export; the restore inserting the cards
 * before the setups (the first case, on the table's foreign key); the restore leaving the journal's own lists in place
 * under a file that holds its own; an older file's cards refused for carrying `author_label` (`asCardsAreNow` left out
 * of the read); an older file replacing the journal's setups; an older file's label matched with regard to case; an
 * older file re-adding a seeded source no card of it names; the file's invented id kept in place of the journal's; a
 * source matched by name only (the renamed seed, inserted a second time) — each turned a case below red.
 */
const NOW = new Date('2026-10-27T10:00:00+03:30')
const LATER = '2026-10-28T09:00:00+03:30'
const [CLAUDE, CHATGPT] = AI_SOURCES_BEFORE_0029.map((source) => source.id) as [string, string]
const BLSH_ID = '7f1c2f4e-6b7a-4d3e-8a91-2c5d7e9f0a1b'
const GEMINI_ID = '7f1c2f4e-6b7a-4d3e-8a91-2c5d7e9f0a1c'
const BLSH: SetupInput = { name: 'BLSH', version: '1', description: 'Buy low, sell high.', own_exit_plan: 0, rr_min_hundredths: null, day_context: null, checklist: [{ wording: 'خرید در کف' }, { wording: 'حجم طبق پلن است' }] }

let temp: TempDb
beforeEach(() => {
  temp = makeTempDb()
})
afterEach(() => {
  temp.cleanup()
})

/** A journal that uses both lists: his own setup on a trade, an AI of his own on a note, and the seeded ones beside them. */
function journalInUse() {
  const account = createAccount(temp.db, makeAccount())
  const blsh = createSetup(temp.db, BLSH_ID, BLSH, INSTANT)
  const gemini = createAiSource(temp.db, GEMINI_ID, 'Gemini', INSTANT)
  const cards = [
    createCard(temp.db, makeTradeCard(account.id, { setup_id: BLSH_ID, checklist_answers: { 1: 'YES', 2: 'NO' }, mt5_ticket: 'DEAL:70' }), { by: 'owner' }),
    createCard(temp.db, makeTradeCard(account.id, { setup_id: 'SP2L@1.0', checklist_answers: { 8: 'YES' }, sort_index: 1 }), { by: 'owner' }),
    createCard(temp.db, makeCard(account.id, { kind: 'NOTE', timeframe: null, author: 'AI', author_source_id: GEMINI_ID, sort_index: 2 }), { by: 'owner' }),
    createCard(temp.db, makeCard(account.id, { author: 'AI', author_source_id: CLAUDE, sort_index: 3 }), { by: 'owner' }),
  ]
  return { account, blsh, gemini, cards }
}

describe('a backup taken since 0029', () => {
  it('holds both lists whole — every setup with its checklist in order, every source — under the ids the journal holds', () => {
    const { blsh, gemini } = journalInUse()
    const journal = exportJournal(temp.db, NOW)
    expect(journal.setups).toEqual([blsh, ...SETUPS_BEFORE_0029].sort((a, b) => (a.id < b.id ? -1 : 1)))
    expect(journal.ai_sources).toEqual([gemini, ...AI_SOURCES_BEFORE_0029].sort((a, b) => (a.id < b.id ? -1 : 1)))
    expect(journal.setups?.find((setup) => setup.id === BLSH_ID)?.checklist).toEqual([{ item_id: '1', wording: 'خرید در کف' }, { item_id: '2', wording: 'حجم طبق پلن است' }])
  })

  /** "Keep ids stable": a restore must give back the very ids the statistics will group by. */
  it('restores both lists and every card exactly, id for id — and everything he did to either list afterwards is gone', () => {
    const { cards } = journalInUse()
    const before = { setups: listAllSetups(temp.db), sources: listAllAiSources(temp.db) }
    const name = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup.name

    // After the backup: a new version of his setup, a retired one, a renamed and a hidden source, a brand-new one of each.
    saveSetup(temp.db, BLSH_ID, { ...BLSH, version: '2', own_exit_plan: 1 }, () => crypto.randomUUID(), LATER)
    retireSetup(temp.db, 'SP2L@1.0', LATER)
    createSetup(temp.db, crypto.randomUUID(), { ...BLSH, name: 'Later', checklist: [] }, LATER)
    updateAiSource(temp.db, CLAUDE, { name: 'Claude Opus', hidden: 1 }, LATER)
    const later = createAiSource(temp.db, crypto.randomUUID(), 'Later AI', LATER)
    updateCard(temp.db, cards[3]?.id ?? '', { author_source_id: later.id }, LATER, { by: 'owner' })
    expect(listAllSetups(temp.db)).toHaveLength(5)

    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)

    expect(listAllSetups(temp.db)).toEqual(before.setups)
    expect(listAllAiSources(temp.db)).toEqual(before.sources)
    for (const card of cards) expect(getCard(temp.db, card.id)).toEqual(card)
    expect(listSetups(temp.db).map((setup) => [setup.id, setup.cards])).toEqual([[BLSH_ID, 1], ['SP2L@1.0', 1], ['NONE', 0]])
    expect(listAiSources(temp.db).map((source) => [source.name, source.cards])).toEqual([['ChatGPT', 0], ['Claude', 1], ['Gemini', 1]])
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('carries his day mark through a backup and back — and a file from before 0070, with no mark, restores none (PLAY-1A, D-991)', () => {
    const { blsh } = journalInUse()
    // In use, so only a note may change in place — the mark is one: his checklist sent as stored, with its ids.
    const asStored = { ...BLSH, checklist: blsh.checklist }
    expect(saveSetup(temp.db, BLSH_ID, { ...asStored, day_context: 'RANGE' }, () => crypto.randomUUID(), LATER)).toMatchObject({ edit: { how: 'in-place', fields: 'description' } })
    const stored = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
    saveSetup(temp.db, BLSH_ID, asStored, () => crypto.randomUUID(), LATER) // cleared after the backup
    const mark = (): string | null | undefined => listAllSetups(temp.db).find((setup) => setup.id === BLSH_ID)?.day_context
    expect(mark()).toBeNull()

    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, stored.name)
    expect(mark()).toBe('RANGE')

    const journal = readBackupJournal(stored)
    const before0070 = journal.setups?.map((setup) => Object.fromEntries(Object.entries(setup).filter(([column]) => column !== 'day_context')))
    fs.writeFileSync(path.join(stored.directory, 'journal.json'), JSON.stringify({ ...journal, setups: before0070 }))
    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, stored.name)
    expect(mark()).toBeNull()
  })

  it('refuses a file whose card names a setup or a source it does not hold, before anything is touched', () => {
    const { cards } = journalInUse()
    const stored = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
    const journal = readBackupJournal(stored)
    const rewrite = (change: object): void => { fs.writeFileSync(path.join(stored.directory, 'journal.json'), JSON.stringify({ ...journal, ...change })) }

    rewrite({ setups: journal.setups?.filter((setup) => setup.id !== BLSH_ID) })
    expect(() => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, stored.name)).toThrow(/names a setup that is not in this backup/)
    rewrite({ ai_sources: journal.ai_sources?.filter((source) => source.id !== GEMINI_ID) })
    expect(() => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, stored.name)).toThrow(/names an AI source that is not in this backup/)
    rewrite({ cards: journal.cards.map((card) => (card.id === cards[1]?.id ? { ...card, checklist_answers: { 9: 'YES' } } : card)) })
    expect(() => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, stored.name)).toThrow(/this setup has no such checklist item/)

    expect(listAllCards(temp.db)).toEqual(cards)
    expect(listAllSetups(temp.db)).toHaveLength(3)
  })
})

/**
 * A backup as one from before 0029 is written: no `setups`, no `ai_sources`, and each card holding its AI's name as
 * text. Made from a real export of the journal in `temp`, with the labels given by hand.
 */
function olderBackupOf(labels: Readonly<Record<string, string | null>>): StoredBackup {
  const stored = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const file = path.join(stored.directory, 'journal.json')
  const journal = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown> & { cards: Card[] }
  const rest = Object.fromEntries(Object.entries(journal).filter(([key]) => key !== 'setups' && key !== 'ai_sources'))
  fs.writeFileSync(file, JSON.stringify({ ...rest, cards: journal.cards.map((card) => cardBefore0029(card, labels[card.id] ?? null)) }))
  return stored
}

describe('a backup from before 0029', () => {
  it('still reads: its cards’ labels become sources by name, whatever the capitals, and the file gains the sources its cards name', () => {
    const account = createAccount(temp.db, makeAccount())
    const [lower, gpt, unknown, unnamed, mine] = [
      createCard(temp.db, makeCard(account.id, { author: 'AI', author_source_id: CLAUDE }), { by: 'owner' }),
      createCard(temp.db, makeCard(account.id, { author: 'AI', author_source_id: CLAUDE, sort_index: 1 }), { by: 'owner' }),
      createCard(temp.db, makeCard(account.id, { author: 'AI', author_source_id: CLAUDE, sort_index: 2 }), { by: 'owner' }),
      createCard(temp.db, makeCard(account.id, { author: 'AI', sort_index: 3 }), { by: 'owner' }),
      createCard(temp.db, makeCard(account.id, { sort_index: 4 }), { by: 'owner' }),
    ] as [Card, Card, Card, Card, Card]
    const stored = olderBackupOf({ [lower.id]: 'claude', [gpt.id]: 'CHATGPT', [unknown.id]: 'Gemini' })

    const read = readBackupJournal(stored)
    const nameOf = (card: Card): string | null => read.ai_sources?.find((source) => source.id === read.cards.find((one) => one.id === card.id)?.author_source_id)?.name ?? null
    expect([lower, gpt, unknown, unnamed, mine].map(nameOf)).toEqual(['Claude', 'ChatGPT', 'Gemini', null, null])
    expect(read.cards.find((one) => one.id === lower.id)?.author_source_id).toBe(CLAUDE)
    expect(read.cards.find((one) => one.id === gpt.id)?.author_source_id).toBe(CHATGPT)
    expect(read.setups).toBeUndefined()
    // A file from before 0067 holds no reference ids: they are given on restore (NOTE-1B, D-975).
    expect(read.cards.map((card) => ({ ...card, author_source_id: null }))).toEqual([lower, gpt, unknown, unnamed, mine].map((card) => ({ ...card, author_source_id: null, ref: null })))
  })

  it('restores onto the journal’s OWN lists: the setups he has defined since stand, and each label names the journal’s source of that name', () => {
    const { account, blsh, gemini, cards } = journalInUse()
    const [, sp2lTrade, byGemini, byClaude] = cards as [Card, Card, Card, Card]
    // The older file cannot hold a card naming BLSH — the setup did not exist — so that card is not in it.
    temp.db.prepare('DELETE FROM cards WHERE id = ?').run(cards[0]?.id)
    const unknown = createCard(temp.db, makeCard(account.id, { author: 'AI', author_source_id: CLAUDE, sort_index: 9 }), { by: 'owner' })
    const stored = olderBackupOf({ [byGemini.id]: 'GEMINI', [byClaude.id]: 'claude', [unknown.id]: 'Perplexity' })

    // Since that backup he hid Gemini and deleted ChatGPT, which no card names.
    updateAiSource(temp.db, GEMINI_ID, { hidden: 1 }, LATER)
    temp.db.prepare('DELETE FROM ai_sources WHERE id = ?').run(CHATGPT)

    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, stored.name)

    // His setups are his: the file held none, so it took none away.
    expect(listAllSetups(temp.db)).toEqual([blsh, ...SETUPS_BEFORE_0029].sort((a: Setup, b: Setup) => (a.id < b.id ? -1 : 1)))
    // Each label found the journal's own source — by its own id, hidden as he left it — and only the unknown one was added.
    const sources = listAiSources(temp.db)
    expect(sources.map((source) => [source.name, source.hidden, source.cards])).toEqual([['Claude', 0, 1], ['Gemini', 1, 1], ['Perplexity', 0, 1]])
    expect(getCard(temp.db, byGemini.id)).toEqual({ ...byGemini, author_source_id: gemini.id })
    expect(getCard(temp.db, byClaude.id)).toEqual(byClaude)
    expect(getCard(temp.db, unknown.id)?.author_source_id).toBe(sources.find((source) => source.name === 'Perplexity')?.id)
    expect(getCard(temp.db, sp2lTrade.id)).toEqual(sp2lTrade)
    // ChatGPT was his to delete, and no card of the file names it: an older file does not bring it back.
    expect(sources.some((source) => source.name === 'ChatGPT')).toBe(false)
    expect(listAllCards(temp.db)).toHaveLength(4)
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  /**
   * `data-integrity-reviewer`'s finding (D-515), red before its fix: the file's `Claude` maps to the seeded id, the
   * journal holds that id under another name, no NAME matched — and the restore tried to insert the id a second time.
   * A label named the seeded source then, and that source is the same one whatever he has called it since.
   */
  it('restores a card that named Claude onto the seeded source he has since renamed — the same id, his new name, no second row', () => {
    const account = createAccount(temp.db, makeAccount())
    const byClaude = createCard(temp.db, makeCard(account.id, { author: 'AI', author_source_id: CLAUDE }), { by: 'owner' })
    const stored = olderBackupOf({ [byClaude.id]: 'Claude' })
    updateAiSource(temp.db, CLAUDE, { name: 'Claude Opus' }, LATER)

    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, stored.name)

    expect(getCard(temp.db, byClaude.id)).toEqual(byClaude)
    expect(listAiSources(temp.db).map((source) => [source.id, source.name, source.cards])).toEqual([[CHATGPT, 'ChatGPT', 0], [CLAUDE, 'Claude Opus', 1]])
  })

  it('restores answers to SP2L v1.0’s eight items whatever he has done to his setups since: that version is never edited in place', () => {
    const account = createAccount(temp.db, makeAccount())
    const answered = createCard(temp.db, makeTradeCard(account.id, { setup_id: 'SP2L@1.0', checklist_answers: { 6: 'YES', 8: 'NO' } }), { by: 'owner' })
    const stored = olderBackupOf({})
    temp.db.prepare('DELETE FROM cards').run()
    // No card names it now — and still a shorter checklist is a new version, not an edit of the one the file answers.
    expect(saveSetup(temp.db, 'SP2L@1.0', { name: 'SP2L', version: '1.0', description: '', own_exit_plan: 1, rr_min_hundredths: null, day_context: null, checklist: SETUPS_BEFORE_0029[0]?.checklist.slice(0, 5) ?? [] }, () => crypto.randomUUID(), LATER))
      .toEqual({ edit: { how: 'refused', reason: 'needs-a-new-version-label' } })

    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, stored.name)
    expect(getCard(temp.db, answered.id)).toEqual(answered)
  })
})
