import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { DAY_FACTS_VERSION, StoredDayFactsSchema } from '../../shared/schemas/day-review.ts'
import { takeBackup } from '../backup/export.ts'
import { restoreBackup } from '../backup/restore.ts'
import { dayFacts, factsDiffer } from '../domain/day-review/facts.ts'
import { tipFactLines } from '../domain/day-export/tips-text.ts'
import { readDayReviewInput } from '../http/day-review-input.ts'
import { createAccount } from '../repository/accounts.ts'
import { answerImpression, insertImpression, listAllImpressions } from '../repository/lesson-impressions.ts'
import { putBackLesson } from '../repository/lessons.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { lesson } from '../test-support/tips.ts'

/**
 * **«نکته‌های امروز» frozen with the snapshot, and the tips through a backup** (MENTOR-1B): v13 carries the day's tips
 * as shown and answered; a tip shown or answered after the review never marks it changed, and a v12 snapshot still
 * reads; the rotation's impression — a reason and a slot 1A's backups never held — comes back from a restore exactly.
 */
const DAY = '2026-11-02'
let temp: TempDb
let accountId: string

beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount({ name: 'FeneFX', mt5_account_number: 96_938 })).id
  putBackLesson(temp.db, lesson(1, { text_fa: 'نفس، بعد تصمیم.', mentor: 'Steenbarger' }))
  putBackLesson(temp.db, lesson(2, { text_fa: 'بگذار استاپ خودش مرا بیرون کند.', mentor: 'Jeff Holden (SMB)' }))
})
afterEach(() => { temp.cleanup() })

const show = (n: number, clock: string, reason: 'ROTATION' | 'AFTER_LOSS', slot: 'TOAST' | 'RESULT_MOOD'): string => {
  const id = crypto.randomUUID()
  insertImpression(temp.db, { id, lesson_id: lesson(n).id, account_id: accountId, broker_day: DAY, slot, trigger_code: reason, shown_at: `${DAY}T${clock}:00+03:30`, response: null, responded_at: null })
  return id
}

describe('v13: the day’s tips in the review’s facts', () => {
  it('freezes each tip as shown and answered, in order, and says them in day.md', () => {
    const rotation = show(2, '10:05', 'ROTATION', 'TOAST')
    show(1, '15:16', 'AFTER_LOSS', 'RESULT_MOOD')
    answerImpression(temp.db, rotation, 'USEFUL', `${DAY}T10:06:00+03:30`)
    const facts = dayFacts(readDayReviewInput(temp.db, accountId, DAY))
    expect(facts.facts_version).toBe(13)
    expect(facts.tips).toEqual([
      { text_fa: 'بگذار استاپ خودش مرا بیرون کند.', mentor: 'Jeff Holden (SMB)', reason: 'ROTATION', slot: 'TOAST', shown_at: `${DAY}T10:05:00+03:30`, response: 'USEFUL' },
      { text_fa: 'نفس، بعد تصمیم.', mentor: 'Steenbarger', reason: 'AFTER_LOSS', slot: 'RESULT_MOOD', shown_at: `${DAY}T15:16:00+03:30`, response: null },
    ])
    expect(StoredDayFactsSchema.parse(JSON.parse(JSON.stringify(facts)))).toEqual(facts)
    expect(tipFactLines(facts)).toEqual([
      '- Tips shown (n=2):',
      '  - 10:05 ROTATION (TOAST), Jeff Holden (SMB): بگذار استاپ خودش مرا بیرون کند. — useful.',
      '  - 15:16 AFTER_LOSS (RESULT_MOOD), Steenbarger: نفس، بعد تصمیم. — not answered.',
    ])
  })

  it('never marks a review changed for a tip shown or answered after it', () => {
    const frozen = dayFacts(readDayReviewInput(temp.db, accountId, DAY))
    const id = show(1, '18:00', 'AFTER_LOSS', 'RESULT_MOOD')
    answerImpression(temp.db, id, 'NOT_NOW', `${DAY}T18:01:00+03:30`)
    const now = dayFacts(readDayReviewInput(temp.db, accountId, DAY))
    expect(now.tips).toHaveLength(1)
    expect(factsDiffer(frozen, now)).toBe(false)
  })

  it('reads a v12 snapshot as it was, and compares it without the tips', () => {
    const now = dayFacts(readDayReviewInput(temp.db, accountId, DAY))
    const v12 = StoredDayFactsSchema.parse({ ...Object.fromEntries(Object.entries(now).filter(([key]) => key !== 'tips')), facts_version: 12 })
    expect(v12.facts_version).toBe(12)
    expect('tips' in v12).toBe(false)
    expect(factsDiffer(v12, now)).toBe(false)
    expect(tipFactLines(v12)).toEqual([])
    expect(DAY_FACTS_VERSION).toBe(13)
  })

  it('says no tips as none, and tips not read as nothing at all', () => {
    const none = dayFacts(readDayReviewInput(temp.db, accountId, DAY))
    expect(tipFactLines(none)).toEqual(['- Tips shown: none.'])
    expect(tipFactLines({ ...none, tips: null })).toEqual([])
  })
})

describe('the tips through a backup', () => {
  it('bring the rotation’s impression back exactly, its reason and slot and answer', () => {
    const id = show(2, '10:05', 'ROTATION', 'TOAST')
    answerImpression(temp.db, id, 'USEFUL', `${DAY}T10:06:00+03:30`)
    const before = listAllImpressions(temp.db)
    const NOW = new Date('2026-11-03T02:00:00+03:30')
    const { name } = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
    insertImpression(temp.db, { ...before[0]!, id: crypto.randomUUID(), response: null, responded_at: null })
    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name, 'WORK')
    expect(listAllImpressions(temp.db)).toEqual(before)
  })
})
