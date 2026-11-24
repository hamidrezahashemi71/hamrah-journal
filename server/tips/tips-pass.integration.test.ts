import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { GuardStatus } from '../../shared/live-guard/status.ts'
import type { TipResponse } from '../../shared/tips/wire.ts'
import { localDay } from '../../shared/time.ts'
import { createAccount } from '../repository/accounts.ts'
import { insertImpression, listAllImpressions } from '../repository/lesson-impressions.ts'
import { putBackLesson } from '../repository/lessons.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { lesson, T10_SOURCE, watching } from '../test-support/tips.ts'
import { QUIET_AFTER_MS } from '../domain/tips/hold.ts'
import { createTipMemory, type TipMemory } from './memory.ts'
import { createTipPass } from './pass.ts'
import type { TipWindow } from './window.ts'

/**
 * **The rotation's window, on the loop** (MENTOR-1B; SMB7 item 2): it speaks for the watched account only after his
 * first open of the day and when its schedule says; **never while the page reports an open dialog, nor in the minute
 * after one closes, nor in the minute after a position opens or closes** (the red-proof of "never during order entry");
 * T10 first while a position is open; and his press in the window lands as the impression's answer.
 */
const T0 = new Date('2026-11-03T06:00:00Z')
const DAY = localDay(T0)
const MINUTE = 60_000

let temp: TempDb
let now: Date
let status: GuardStatus
let memory: TipMemory
let accountId: string
let opened: { request: Parameters<TipWindow>[0]; answer: (response: TipResponse) => void }[]

function pass(desktop = true) {
  return createTipPass({
    db: temp.db, now: () => now, newId: () => crypto.randomUUID(), status: () => status, memory,
    settings: () => ({ max_per_day: 5, repeat_gap_days: 7, window_seconds: 30, desktop }),
    window: (request, answer) => { opened.push({ request, answer }) }, language: () => 'fa', afterWrite: () => undefined,
    palette: () => ({ ground: '#2a2620', edge: '#554e44', ink: '#ede7dd', quiet: '#a59b91', hover: '#3a342c', mark: '#da886c' }),
  })
}
const tick = (rotation: ReturnType<typeof pass>, at: number): void => { now = new Date(at); rotation.tick(now, { accountId, login: 96_938 }) }

beforeEach(() => {
  temp = makeTempDb()
  memory = createTipMemory()
  opened = []
  now = T0
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: null })).id
  status = watching(accountId, 0)
  putBackLesson(temp.db, lesson(1, { polarity: 'STRENGTH' }))
  putBackLesson(temp.db, lesson(10, { source_ref: T10_SOURCE }))
  insertImpression(temp.db, {
    id: crypto.randomUUID(), lesson_id: lesson(1).id, account_id: accountId, broker_day: '2026-09-01', slot: 'TOAST', trigger_code: 'ROTATION',
    shown_at: '2026-09-01T10:00:00+03:30', response: null, responded_at: null,
  })
})

afterEach(() => { temp.cleanup() })

describe('the rotation’s window', () => {
  it('is silent before his first open of the day, and speaks once due after it', () => {
    const rotation = pass()
    tick(rotation, T0.getTime() + 40 * MINUTE)
    expect(opened).toEqual([])
    memory.look(accountId, DAY, T0.getTime())
    tick(rotation, T0.getTime() + 40 * MINUTE)
    expect(opened).toHaveLength(1)
    expect(opened[0]?.request).toMatchObject({ seconds: 30, rtl: true, words: { useful: 'به‌دردبخور بود', notNow: 'الان نه', close: 'بستن' } })
    expect(listAllImpressions(temp.db).at(-1)).toMatchObject({ slot: 'TOAST', trigger_code: 'ROTATION', broker_day: DAY })
    expect(rotation.changedAt()).not.toBeNull()
  })

  it('never opens while the page reports an open dialog, nor in the minute after it closes', () => {
    const rotation = pass()
    memory.look(accountId, DAY, T0.getTime())
    const due = T0.getTime() + 40 * MINUTE
    memory.report({ busy: true, theme: 'dark' }, due - 1_000)
    tick(rotation, due)
    expect(opened).toEqual([])
    memory.report({ busy: false, theme: 'dark' }, due + 5_000)
    tick(rotation, due + 5_000 + QUIET_AFTER_MS - 1)
    expect(opened).toEqual([])
    expect(listAllImpressions(temp.db)).toHaveLength(1)
    tick(rotation, due + 5_000 + QUIET_AFTER_MS)
    expect(opened).toHaveLength(1)
  })

  it('waits a minute after a position opens, then leads with T10 while it is open', () => {
    const rotation = pass()
    memory.look(accountId, DAY, T0.getTime())
    tick(rotation, T0.getTime() + MINUTE)
    status = watching(accountId, 1)
    const fill = T0.getTime() + 40 * MINUTE
    tick(rotation, fill)
    expect(opened).toEqual([])
    tick(rotation, fill + QUIET_AFTER_MS)
    expect(opened.map((one) => ('text' in one.request ? one.request.text : null))).toEqual(['درس 10'])
  })

  it('writes his press in the window as the impression’s answer, once', () => {
    const rotation = pass()
    memory.look(accountId, DAY, T0.getTime())
    tick(rotation, T0.getTime() + 40 * MINUTE)
    opened[0]?.answer('USEFUL')
    opened[0]?.answer('NOT_NOW')
    expect(listAllImpressions(temp.db).at(-1)).toMatchObject({ response: 'USEFUL' })
  })

  it('is silent with the window off in the settings, and writes nothing', () => {
    const rotation = pass(false)
    memory.look(accountId, DAY, T0.getTime())
    tick(rotation, T0.getTime() + 40 * MINUTE)
    expect(opened).toEqual([])
    expect(listAllImpressions(temp.db)).toHaveLength(1)
  })
})
