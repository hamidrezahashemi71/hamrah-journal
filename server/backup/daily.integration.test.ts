import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { localDay } from '../../shared/time.ts'
import { createApp } from '../http/app.ts'
import { createCardImage } from '../repository/card-images.ts'
import { makeImage } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createDailyBackup, type DailyBackup } from './daily.ts'
import { BACKUPS_KEPT, listBackups, readBackupJournal } from './store.ts'

/**
 * **The automatic backup, through the HTTP app it lives behind** (14d, D-212).
 *
 * The clock is a variable the test moves. Every instant is noon UTC on a different date, so each is a
 * different *local* day in any timezone the suite runs in — the expectations use `localDay` itself
 * rather than a hardcoded date for the same reason.
 */

let temp: TempDb
let clock: Date
let log: ReturnType<typeof vi.fn<(message: string) => void>>
let daily: DailyBackup
let app: ReturnType<typeof createApp>
let idCounter: number

const onDay = (n: number, hour = 12): Date => new Date(Date.UTC(2026, 8, 10 + n, hour))

function build(backupsRoot = temp.backupsRoot, mediaRoot = temp.mediaRoot): void {
  daily = createDailyBackup({ db: temp.db, backupsRoot, mediaRoot, now: () => clock, log })
  app = createApp({
    db: temp.db,
    mediaRoot,
    dataRoot: temp.dataRoot,
    backupsRoot,
    now: () => clock,
    newId: () => `00000000-0000-4000-8000-${String(++idCounter).padStart(12, '0')}`,
    dailyBackup: daily,
  })
}

beforeEach(() => {
  temp = makeTempDb()
  clock = onDay(0)
  idCounter = 0
  log = vi.fn<(message: string) => void>()
  build()
})

afterEach(() => {
  temp.cleanup()
})

/** The trigger runs on the next turn of the loop (`app.ts`); a request here returns once it has had its turn. */
const settle = () => new Promise<void>((resolve) => { setImmediate(resolve) })

async function send(method: string, url: string, body?: unknown): Promise<Response> {
  const init: RequestInit =
    body === undefined
      ? { method }
      : body instanceof FormData
        ? { method, body }
        : { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
  const response = await app.request(url, init)
  await settle()
  return response
}

async function createAccount(): Promise<string> {
  const response = await send('POST', '/api/accounts', {
    name: 'Live',
    account_type: 'LIVE',
    broker: 'Broker',
    opened_on: '2026-09-01',
    initial_balance_minor: 1_000_000,
  })
  expect(response.status).toBe(201)
  return ((await response.json()) as { id: string }).id
}

async function writeNote(accountId: string, body: string): Promise<Response> {
  return send('POST', '/api/cards', { account_id: accountId, kind: 'NOTE', body })
}

const backups = () => listBackups(temp.backupsRoot)
const dayOf = (index: number): string | undefined =>
  backups()[index] === undefined ? undefined : readBackupJournal(backups()[index]!).created_at.slice(0, 10)

describe('the first write of a day takes a backup', () => {
  it('takes one after the write, marked daily, holding that write', async () => {
    expect(backups()).toHaveLength(0)

    await createAccount()

    expect(backups()).toHaveLength(1)
    const journal = readBackupJournal(backups()[0]!)
    expect(journal.trigger).toBe('daily')
    expect(journal.accounts).toHaveLength(1) // taken after the write committed
    expect(dayOf(0)).toBe(localDay(clock))
  })

  it('takes no second one that day, however many writes follow', async () => {
    const accountId = await createAccount()
    clock = onDay(0, 18)
    await writeNote(accountId, 'later the same day')
    await writeNote(accountId, 'and again')

    expect(backups()).toHaveLength(1)
    expect(readBackupJournal(backups()[0]!).cards).toHaveLength(0)
  })

  it('takes the next one with the first write of the next day', async () => {
    const accountId = await createAccount()
    clock = onDay(1)
    await writeNote(accountId, 'tomorrow')

    expect(backups()).toHaveLength(2)
    expect(dayOf(0)).toBe(localDay(onDay(1)))
    expect(readBackupJournal(backups()[0]!).cards).toHaveLength(1)
  })

  it('takes nothing on days with no writes — an idle week does not push good copies out', async () => {
    const accountId = await createAccount()
    for (const n of [1, 2, 3]) {
      clock = onDay(n)
      expect((await app.request('/api/accounts')).status).toBe(200)
      expect((await app.request(`/api/accounts/${accountId}/days/2026-09-10`)).status).toBe(200)
    }
    expect(backups()).toHaveLength(1)

    clock = onDay(4)
    await writeNote(accountId, 'back after three days')
    expect(backups().map((_, index) => dayOf(index))).toEqual([localDay(onDay(4)), localDay(onDay(0))])
  })

  it('counts every kind of write: an edit and a delete each open a new day', async () => {
    const accountId = await createAccount()
    const card = (await (await writeNote(accountId, 'x')).json()) as { id: string }

    clock = onDay(1)
    expect((await send('PATCH', `/api/cards/${card.id}`, { body: 'edited' })).status).toBe(200)
    clock = onDay(2)
    expect((await send('DELETE', `/api/cards/${card.id}`)).status).toBe(200)

    expect(backups()).toHaveLength(3)
  })
})

function pngForm(): FormData {
  const form = new FormData()
  const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  form.append('file', new File([bytes], 'shot.png', { type: 'image/png' }))
  return form
}

describe('a pasted screenshot counts as a write', () => {
  it("takes the day's backup, with the screenshot in it", async () => {
    const accountId = await createAccount()
    const card = (await (await writeNote(accountId, 'x')).json()) as { id: string }
    clock = onDay(1)

    const response = await send('POST', `/api/cards/${card.id}/images`, pngForm())

    expect(response.status).toBe(201)
    expect(backups()).toHaveLength(2)
    expect(readBackupJournal(backups()[0]!).card_images).toHaveLength(1)
  })
})

describe('what does not take one', () => {
  it('a refused write', async () => {
    const response = await send('POST', '/api/cards', { account_id: 'no-such-account', kind: 'NOTE', body: 'x' })
    expect(response.status).toBe(400)
    expect(backups()).toHaveLength(0)
  })

  it('a write that fails on the server', async () => {
    const accountId = await createAccount()
    const card = (await (await writeNote(accountId, 'x')).json()) as { id: string }
    const blocked = path.join(temp.dataRoot, 'media-is-a-file')
    fs.writeFileSync(blocked, '')
    build(temp.backupsRoot, blocked)
    clock = onDay(1)

    const response = await send('POST', `/api/cards/${card.id}/images`, pngForm())

    expect(response.status).toBe(500)
    expect(backups()).toHaveLength(1)
  })

  it('a write to something that is not there', async () => {
    expect((await send('DELETE', '/api/cards/missing')).status).toBe(404)
    expect(backups()).toHaveLength(0)
  })

  it('a restore, and the day stays open for the next real write', async () => {
    const accountId = await createAccount()
    clock = onDay(1)
    expect((await send('POST', '/api/backups/restore')).status).toBe(200)
    expect(backups()).toHaveLength(1) // the restore's own snapshot is under _pre-restore, not here

    await writeNote(accountId, 'first real write of day 1')
    expect(backups()).toHaveLength(2)
  })

  /**
   * **A day already backed up by the button — and 21C changed what the button does on an unchanged
   * journal, which changes this.**
   *
   * The press below finds yesterday's automatic backup already holding exactly this journal, so it writes
   * nothing and answers `200`. The day is therefore *not* covered, and the note that follows takes its own
   * automatic backup — which is the safe way round, and the reason this is asserted rather than left to be
   * noticed: the day is covered by **a folder dated today**, never by a press having happened
   * (`isDayCovered`). A press that marked the day while writing nothing would leave that note in no backup
   * at all.
   */
  it('a day whose press found nothing to write still gets its automatic backup', async () => {
    const accountId = await createAccount()
    clock = onDay(1)
    expect((await send('POST', '/api/backups')).status).toBe(200)
    expect(backups()).toHaveLength(1)

    await writeNote(accountId, 'after pressing the button')

    expect(backups()).toHaveLength(2)
    expect(readBackupJournal(backups()[0]!).trigger).toBe('daily')
  })

  /**
   * **And the press still writes for the case the automatic one cannot cover**: a change made *after* the
   * day's first. The daily trigger fires once a day, so everything he writes after it is in no backup
   * until he presses the button — which is the whole reason the button exists beside it (D-212, D-214).
   */
  it('a change made after the day’s automatic backup is what a press saves', async () => {
    const accountId = await createAccount()
    clock = onDay(1)
    await writeNote(accountId, 'the first change of the day')
    await writeNote(accountId, 'and one after it, in no backup yet')
    expect(backups()).toHaveLength(2)

    expect((await send('POST', '/api/backups')).status).toBe(201)

    /**
     * The count is still two because this suite's clock is **frozen per day**, so the press writes to the
     * folder name the day's automatic backup already has and replaces it (`writeBackup`). That is a
     * property of the fixture, not of his machine — which is why what is asserted here is the *contents*.
     */
    const newest = readBackupJournal(backups()[0]!)
    expect(newest.trigger).toBe('manual')
    expect(newest.cards.map((card) => card.body)).toContain('and one after it, in no backup yet')
  })

  it('a restarted server, when the disk already has today', async () => {
    await createAccount()
    build() // a new run: nothing in memory
    await createAccount()
    expect(backups()).toHaveLength(1)
  })
})

describe('a backup that fails never fails the write', () => {
  it('keeps the card when a screenshot is missing from disk, and says so once', async () => {
    const accountId = await createAccount()
    const card = (await (await writeNote(accountId, 'has an image')).json()) as { id: string }
    createCardImage(temp.db, makeImage(card.id), { by: 'owner' }) // a row whose files were never written

    clock = onDay(1)
    const response = await writeNote(accountId, 'the trade he is recording')
    expect(response.status).toBe(201)
    expect(((await response.json()) as { body: string }).body).toBe('the trade he is recording')

    expect(backups()).toHaveLength(1) // yesterday's, untouched
    expect(log).toHaveBeenCalledTimes(1)
    expect(daily.status().failure).toMatchObject({ day: localDay(onDay(1)) })
    expect(fs.readdirSync(temp.backupsRoot).filter((name) => name.startsWith('.tmp-'))).toEqual([])

    // One attempt a day: the next write does not repeat a copy that will fail again.
    await writeNote(accountId, 'another')
    expect(log).toHaveBeenCalledTimes(1)
  })

  it('keeps the card when the backups folder cannot be written at all', async () => {
    const blocked = path.join(temp.dataRoot, 'not-a-folder')
    fs.writeFileSync(blocked, 'a file where the backups folder should be')
    build(blocked)

    const response = await send('POST', '/api/accounts', {
      name: 'Still saved',
      account_type: 'LIVE',
      broker: 'B',
      opened_on: '2026-09-01',
      initial_balance_minor: 1,
    })
    expect(response.status).toBe(201)
    expect((await (await app.request('/api/accounts')).json()) as unknown[]).toHaveLength(1)
    expect(log).toHaveBeenCalledTimes(1)
  })

  it('reports the failure on the list, and stops once the button has backed the day up', async () => {
    const accountId = await createAccount()
    const card = (await (await writeNote(accountId, 'x')).json()) as { id: string }
    const image = createCardImage(temp.db, makeImage(card.id), { by: 'owner' })

    clock = onDay(1)
    await writeNote(accountId, 'y')
    const list = async () => (await (await app.request('/api/backups/list')).json()) as {
      daily: { enabled: boolean; failure: { day: string } | null }
    }
    expect((await list()).daily).toMatchObject({ enabled: true, failure: { day: localDay(onDay(1)) } })

    // He fixes the cause (here: the image goes) and presses the button.
    expect((await send('DELETE', `/api/images/${image.id}`)).status).toBe(200)
    expect((await send('POST', '/api/backups')).status).toBe(201)
    expect((await list()).daily.failure).toBeNull()
  })

  it('stops reporting it once the button has backed up on any later day', async () => {
    const accountId = await createAccount()
    const card = (await (await writeNote(accountId, 'x')).json()) as { id: string }
    const image = createCardImage(temp.db, makeImage(card.id), { by: 'owner' })
    clock = onDay(1)
    await writeNote(accountId, 'y')
    expect((await send('DELETE', `/api/images/${image.id}`)).status).toBe(200) // day 1 is settled: no retry
    expect(daily.status().failure).not.toBeNull()

    clock = onDay(3) // no write that day — only the button
    expect((await send('POST', '/api/backups')).status).toBe(201)
    expect(backups()).toHaveLength(2)
    expect(daily.status().failure).toBeNull()
  })
})

describe('a clock set back', () => {
  it('counts a kept backup from today even when one stamped later sorts newer', async () => {
    clock = onDay(5)
    const accountId = await createAccount()
    clock = onDay(1) // the machine's clock goes back four days
    await writeNote(accountId, 'written with the wrong clock')
    expect(backups()).toHaveLength(2)

    build() // a restart: memory gone, and the newest folder is still the day-5 one
    clock = onDay(1, 13) // later that day, so a second backup would have a name of its own
    await writeNote(accountId, 'again')
    expect(backups()).toHaveLength(2)
  })
})

describe('seven kept', () => {
  it('keeps the newest seven days and drops the oldest', async () => {
    const accountId = await createAccount()
    for (let n = 1; n <= BACKUPS_KEPT; n++) {
      clock = onDay(n)
      await writeNote(accountId, `day ${String(n)}`)
    }

    expect(BACKUPS_KEPT).toBe(7)
    expect(backups()).toHaveLength(7)
    expect(backups().map((_, index) => dayOf(index))).toEqual(
      [7, 6, 5, 4, 3, 2, 1].map((n) => localDay(onDay(n))),
    )
  })
})
