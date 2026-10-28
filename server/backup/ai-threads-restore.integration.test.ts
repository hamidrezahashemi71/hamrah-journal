import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { BackupSchema } from '../../shared/schemas/backup.ts'
import { createAccount } from '../repository/accounts.ts'
import { addAiMessage, aiThreadFor, listAllAiMessages, listAllAiThreads, markAiMessageSaved } from '../repository/ai-threads.ts'
import { createCard } from '../repository/cards.ts'
import { makeAccount, makeCardOfKind } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportJournal, takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0048 across a backup and a restore** (AI-1A, D-795): a day's conversation belongs to its account, so a restore puts
 * back the file's own and nothing else; a file from before 0048 holds none, and the journal is replaced as that file was.
 * A saved answer comes back naming its card — put back after the cards.
 */
let temp: TempDb
let ids: number
beforeEach(() => { temp = makeTempDb(); ids = 0 })
afterEach(() => { temp.cleanup() })

const NOW = new Date('2026-10-28T10:00:00+03:30')
const AT = '2026-10-28T09:00:00+03:30'
const newId = (): string => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`

function journal() {
  const account = createAccount(temp.db, makeAccount())
  const card = createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.ANALYSIS, { body: 'از گفت‌وگو' }), 'as-recorded')
  const thread = aiThreadFor(temp.db, account.id, '2026-10-28', newId, AT)
  addAiMessage(temp.db, { id: newId(), thread_id: thread.id, role: 'USER', body: 'سطح 2345.10؟', image_count: 2, gate: 'MORNING', model: null, input_tokens: 0, output_tokens: 0, outcome: null, saved_card_id: null, created_at: AT })
  const answer = addAiMessage(temp.db, { id: newId(), thread_id: thread.id, role: 'AI', body: 'سناریو', image_count: 0, gate: 'MORNING', model: 'claude-sonnet-5-5', input_tokens: 1500, output_tokens: 400, outcome: 'ANSWERED', saved_card_id: null, created_at: AT })
  markAiMessageSaved(temp.db, answer.id, card.id)
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
  return { account, card, thread, threads: listAllAiThreads(temp.db), messages: listAllAiMessages(temp.db), backUp, restore }
}

describe('0048 across a restore', () => {
  it('is carried by a backup, the saved answer naming its card', () => {
    const { threads, messages, card } = journal()
    const backup = exportJournal(temp.db, NOW)
    expect(backup.ai_threads).toEqual(threads)
    expect(backup.ai_messages).toEqual(messages)
    expect(messages.map((message) => message.saved_card_id)).toEqual([null, card.id])
  })

  it('comes back exactly: a message added after the backup is gone, the saved one is back', () => {
    const { thread, threads, messages, backUp, restore } = journal()
    const { name } = backUp()
    addAiMessage(temp.db, { id: newId(), thread_id: thread.id, role: 'USER', body: 'بعدی', image_count: 0, gate: 'MORNING', model: null, input_tokens: 0, output_tokens: 0, outcome: null, saved_card_id: null, created_at: AT })

    restore(name)

    expect(listAllAiThreads(temp.db)).toEqual(threads)
    expect(listAllAiMessages(temp.db)).toEqual(messages)
  })

  it('a file from before 0048 holds none, and the journal is replaced as that file was', () => {
    const { backUp, restore } = journal()
    const stored = backUp()
    const file = path.join(stored.directory, 'journal.json')
    const { ai_threads, ai_messages, ...before0048 } = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>
    expect([ai_threads, ai_messages].map((list) => (list as unknown[]).length)).toEqual([1, 2])
    expect(BackupSchema.safeParse(before0048).success).toBe(true)
    fs.writeFileSync(file, JSON.stringify(before0048))

    restore(stored.name)

    expect(listAllAiThreads(temp.db)).toEqual([])
    expect(listAllAiMessages(temp.db)).toEqual([])
  })

  it('refuses a thread twice, two threads for one day, a message of a thread or a card not in the file', () => {
    const { threads, messages } = journal()
    const backup = exportJournal(temp.db, NOW)
    const [thread] = threads
    const [question, answer] = messages
    if (thread === undefined || question === undefined || answer === undefined) throw new Error('the journal above holds them')
    const accepted = (changed: Record<string, unknown>) => BackupSchema.safeParse({ ...backup, ...changed }).success
    expect(accepted({ ai_threads: [thread, thread] })).toBe(false)
    expect(accepted({ ai_threads: [thread, { ...thread, id: newId() }] })).toBe(false)
    expect(accepted({ ai_threads: [{ ...thread, account_id: newId() }] })).toBe(false)
    expect(accepted({ ai_threads: [] })).toBe(false)
    expect(accepted({ ai_messages: [question, { ...answer, seq: 1 }] })).toBe(false)
    expect(accepted({ ai_messages: [question, { ...answer, saved_card_id: newId() }] })).toBe(false)
    // Saved as a card of another account the file holds — the live path cannot write it; a damaged file can.
    const other = createAccount(temp.db, makeAccount())
    const theirs = createCard(temp.db, makeCardOfKind(other.id, CARD_KINDS.ANALYSIS, { body: 'دیگری' }), 'as-recorded')
    const both = exportJournal(temp.db, NOW)
    expect(BackupSchema.safeParse({ ...both, ai_messages: [question, { ...answer, saved_card_id: theirs.id }] }).success).toBe(false)
    expect(accepted({})).toBe(true)
  })
})
