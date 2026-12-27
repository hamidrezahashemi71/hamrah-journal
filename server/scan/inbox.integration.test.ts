import fs from 'node:fs'
import path from 'node:path'

import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { INBOX_FOLDER_MAX, INBOX_READS_A_LOOK, type InboxView } from '../../shared/scan/inbox.ts'
import { readPlanBlock } from '../../shared/scan/plan-block.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { AppLanguage } from '../../shared/schemas/telegram-settings.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard, listAllCards } from '../repository/cards.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { recordOutsideCard } from '../repository/outside-cards.ts'
import { setDoorSwitch } from '../repository/plan-door-accounts.ts'
import { getInboxRow, listAllInboxRows, takeInboxRow } from '../repository/plan-inbox.ts'
import { makeCardOfKind } from '../test-support/fixtures.ts'
import { blockText, leave, openFileDoor, planFile } from '../test-support/scan-inbox.ts'
import { DAY, makeExportRoot, NOW_MS, OFFSET, seedScanAccount } from '../test-support/scan-look.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createInboxReader, type InboxReader } from './inbox.ts'
import { inboxRoutes } from './inbox-routes.ts'

/**
 * **The plan folder read, and offered** (SCAN-2, D-1270; the plan's §3B, §9) — real files in a temporary export root, the broker's
 * clock at 12:12:05 of Wednesday 2026-12-09. After every test the folder holds exactly the bytes the test left there.
 *
 * Red-proofs, this file alone: a block offered twice (the plan's 10); a half-written file read as whole (11); a file read on with the
 * door off; a changed file offered by its old row; one file's failure ending the look.
 */
const OTHER = 77_001_122
let temp: TempDb
let exportRoot: ReturnType<typeof makeExportRoot>
let inbox: string
let account: Account
let reader: InboxReader
let logged: string[]
let reported: unknown[]
let language: AppLanguage

beforeEach(() => {
  temp = makeTempDb()
  exportRoot = makeExportRoot()
  inbox = path.join(exportRoot.root, 'plan-inbox')
  account = seedScanAccount(temp.db)
  openFileDoor(temp.db, account.id, inbox)
  logged = []
  reported = []
  language = 'en'
  reader = readerOf()
})
afterEach(() => {
  temp.cleanup()
  exportRoot.cleanup()
  expect(reported).toEqual([])
})

const readerOf = (sim = false, root = exportRoot.root): InboxReader =>
  createInboxReader({ db: temp.db, exportRoot: root, journalRoots: [temp.dataRoot], sim, language: () => language, report: (cause) => reported.push(cause), log: (line) => logged.push(line) })
const put = (name: string, content: string | Uint8Array, ageSeconds?: number): string => leave(inbox, name, content, NOW_MS, ageSeconds)
/** One look, `later` seconds after 12:12:05; the folder's files are byte for byte as they were. */
async function look(later = 0, by = reader): Promise<void> {
  const before = held()
  by.look(new Date(NOW_MS + later * 1000))
  await by.idle()
  expect(held()).toEqual(before)
}
const held = (): Record<string, string> => (fs.existsSync(inbox) ? Object.fromEntries(fs.readdirSync(inbox).map((name) => [name, `${fs.readFileSync(path.join(inbox, name)).toString('hex')} ${String(fs.statSync(path.join(inbox, name)).mtimeMs)}`])) : {})
const row = (name: string) => getInboxRow(temp.db, name)
const states = (): Record<string, string> => Object.fromEntries(listAllInboxRows(temp.db).map((one) => [one.file_name, one.state]))
const shaOf = (text: string): string => { const read = readPlanBlock(text); return read.read === 'WHOLE' ? read.block.sha256 : 'not whole' }
const app = (later = 0, sim = false) => new Hono().route('/api/scan', inboxRoutes({ db: temp.db, exportRoot: exportRoot.root, journalRoots: [temp.dataRoot], now: () => new Date(NOW_MS + later * 1000), sim }))
const view = async (later = 0, id = account.id, sim = false): Promise<InboxView> => (await (await app(later, sim).request(`/api/scan/accounts/${id}/inbox`)).json()) as InboxView
const dismiss = (name: string, id = account.id) => app().request(`/api/scan/accounts/${id}/inbox/${name}/dismiss`, { method: 'POST' })
const plan = () => createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.PLAN, { day: DAY, symbol: 'XAUUSD', direction: 'SHORT', entry_price_scaled: 369_240 }), BY_OWNER)

describe('a file of the broker’s today', () => {
  it('is READY with its first read’s age, and is given with its text; no card is made', async () => {
    const cards = listAllCards(temp.db).length
    const name = put(planFile('121000'), blockText())
    await look()
    expect(row(name)).toEqual({
      file_name: name, size_bytes: Buffer.byteLength(blockText()), mtime_ms: NOW_MS - 60_000, block_sha256: shaOf(blockText()), state: 'READY', refusal: null,
      age_seconds: 125, seen_at: new Date(NOW_MS).toISOString(), card_id: null, account_id: account.id,
    })
    expect(await view()).toEqual({
      on: true, clock: true, too_full: false, counts: { ready: 1, taken: 0, refused: 0 }, refused: null, more: 0,
      ready: [{ file_name: name, text: blockText(), age_seconds: 125, seen_at: new Date(NOW_MS).toISOString() }],
    })
    expect(listAllCards(temp.db)).toHaveLength(cards)
  })

  it('touched, it keeps its first read’s age; rewritten, it is read afresh, and until then it is not given', async () => {
    const name = put(planFile('121000'), blockText())
    await look()
    put(name, blockText(), 30)
    await look(60)
    expect(row(name)).toMatchObject({ state: 'READY', mtime_ms: NOW_MS - 30_000, age_seconds: 125, seen_at: new Date(NOW_MS).toISOString() })
    put(name, blockText(['note: another']), 5)
    expect((await view(60)).ready).toEqual([])
    await look(120)
    expect(row(name)).toMatchObject({ state: 'READY', block_sha256: shaOf(blockText(['note: another'])), age_seconds: 245, seen_at: new Date(NOW_MS + 120_000).toISOString() })
  })

  it('gives the newest three, and counts the others', async () => {
    for (const minute of ['1206', '1207', '1208', '1209', '1210']) put(planFile(`${minute}00`), blockText([`note: ${minute}`]))
    await look()
    const answer = await view()
    expect(answer.ready.map((one) => one.file_name)).toEqual([planFile('121000'), planFile('120900'), planFile('120800')])
    expect(answer).toMatchObject({ more: 2, counts: { ready: 5 } })
  })

  it('three whose files are gone hide no older one', async () => {
    const names = ['1206', '1207', '1208', '1209'].map((minute) => put(planFile(`${minute}00`), blockText([`note: ${minute}`])))
    await look()
    for (const name of names.slice(1)) fs.rmSync(path.join(inbox, name))
    const answer = await view()
    expect([answer.ready.map((one) => one.file_name), answer.more]).toEqual([[names[0]], 0])
  })

  it('dated before today, or named otherwise, or beside a `.tmp`: never opened, no row', async () => {
    put(planFile('121000', '20261208'), blockText())
    put('notes.txt', blockText())
    put(`${planFile('121000')}.tmp`, blockText())
    put('plan-20261209-121000-xauusd.txt', blockText())
    await look()
    expect(states()).toEqual({})
  })
})

describe('a block is offered once', () => {
  it('a second file of it is SEEN_BEFORE — and after the first was taken, set aside or lapsed', async () => {
    const [first, second] = [put(planFile('120900'), blockText()), put(planFile('121000'), blockText())]
    await look()
    expect(states()).toEqual({ [first]: 'READY', [second]: 'SEEN_BEFORE' })
    expect((await dismiss(first)).status).toBe(200)
    put(planFile('121100'), blockText())
    await look(10)
    expect(states()).toEqual({ [first]: 'DISMISSED', [second]: 'SEEN_BEFORE', [planFile('121100')]: 'SEEN_BEFORE' })
  })

  it('a block a plan was already pasted from is SEEN_BEFORE, though that plan is in the bin', async () => {
    const card = plan()
    recordOutsideCard(temp.db, card, { source: 'PLAN_BLOCK', format_version: 2, block_sha256: shaOf(blockText()), scan_id: null, read_written_broker: null, read_tick_broker: null, m1_closed_broker: null, m5_closed_broker: null, chat_clock: null, age_seconds: null, seen_at: new Date(NOW_MS).toISOString() })
    deleteCard(temp.db, card.id, new Date(NOW_MS).toISOString())
    const name = put(planFile('121000'), blockText())
    await look()
    expect(states()).toEqual({ [name]: 'SEEN_BEFORE' })
  })

  it('a taken file touched or rewritten stays taken: its size and time alone move', async () => {
    const name = put(planFile('121000'), blockText())
    await look()
    const card = plan()
    const taken = takeInboxRow(temp.db, { blockSha: shaOf(blockText()), card })
    put(name, blockText(['note: another']), 5)
    await look(10)
    expect(row(name)).toEqual({ ...taken, size_bytes: Buffer.byteLength(blockText(['note: another'])), mtime_ms: NOW_MS - 5_000 })
  })

  it('one that lapsed, and one that was taken, block a second file of the same block', async () => {
    const [passed, used] = [blockText(['expiry_broker: 2026-12-09 12:12:00']), blockText(['note: used'])]
    const [first, second] = [put(planFile('120800'), passed), put(planFile('120900'), used)]
    await look()
    takeInboxRow(temp.db, { blockSha: shaOf(used), card: plan() })
    const [third, fourth] = [put(planFile('121000'), passed), put(planFile('121100'), used)]
    await look(10)
    expect([states(), logged]).toEqual([{ [first]: 'LAPSED', [second]: 'TAKEN', [third]: 'SEEN_BEFORE', [fourth]: 'SEEN_BEFORE' }, []])
  })

  it('written again under another name, its first file gone: offered by the new one, with its first read’s age, and a form open on the old one still saves', async () => {
    const first = put(planFile('120900'), blockText())
    await look()
    fs.rmSync(path.join(inbox, first))
    const second = put(planFile('121000'), blockText())
    await look(60)
    expect(states()).toEqual({ [second]: 'READY' })
    expect(row(second)).toMatchObject({ age_seconds: 125, seen_at: new Date(NOW_MS).toISOString() })
    expect((await view(60)).ready.map((one) => one.file_name)).toEqual([second])
    expect(takeInboxRow(temp.db, { blockSha: shaOf(blockText()), card: plan() })).toMatchObject({ file_name: second, state: 'TAKEN' })
  })

  it('set aside or taken, its file gone and written again under another name: still not offered', async () => {
    const [used, first, second] = [blockText(['note: used']), put(planFile('120800'), blockText()), put(planFile('120900'), blockText(['note: used']))]
    await look()
    await dismiss(first)
    takeInboxRow(temp.db, { blockSha: shaOf(used), card: plan() })
    for (const name of [first, second]) fs.rmSync(path.join(inbox, name))
    const [third, fourth] = [put(planFile('121000'), blockText()), put(planFile('121100'), used)]
    await look(10)
    await look(15)
    expect(states()).toEqual({ [first]: 'DISMISSED', [second]: 'TAKEN', [third]: 'SEEN_BEFORE', [fourth]: 'SEEN_BEFORE' })
  })

  it('a second file of it is offered once the first is gone, or holds another block', async () => {
    const [first, second] = [put(planFile('120900'), blockText()), put(planFile('121000'), blockText())]
    await look()
    put(first, blockText(['note: another']), 5)
    await look(10)
    await look(15)
    expect(states()).toEqual({ [first]: 'READY', [second]: 'READY' })
    const third = put(planFile('121100'), blockText())
    await look(20)
    expect(states()).toMatchObject({ [third]: 'SEEN_BEFORE' })
    fs.rmSync(path.join(inbox, second))
    await look(25)
    expect(states()).toEqual({ [first]: 'READY', [third]: 'READY' })
  })
})

describe('a file that is refused says why, in the app’s language', () => {
  it.each<[string, string | Uint8Array, string]>([
    ['a line that does not read', blockText(['risk_pct: 1']), 'line 9: risk_pct is not a key of version 2'],
    ['a fact of the journal', blockText(['play: Hope']), 'line 9: no play of yours is named Hope'],
    ['no login', blockText([], null), 'line 1: login is missing'],
    ['no block', 'good morning', 'the file holds no «HAMRAH-PLAN» block'],
    ['left half written', blockText().replace('END\n', ''), 'the file was left half written (it has no END)'],
    ['longer than 8 KB', blockText([`note: ${'x'.repeat(8192)}`]), 'the text is longer than 8 KB'],
    ['not UTF-8', Uint8Array.from([...Buffer.from(blockText()), 0xff, 0xfe]), 'the file is not UTF-8 text'],
  ])('%s', async (_name, content, line) => {
    const name = put(planFile('121000'), content)
    await look()
    expect(row(name)).toMatchObject({ state: 'REFUSED', refusal: line, card_id: null })
    expect(await view()).toMatchObject({ counts: { ready: 0, refused: 1 }, refused: { file_name: name, refusal: line } })
  })

  it('in Farsi', async () => {
    language = 'fa'
    const name = put(planFile('121000'), blockText().replace('END\n', ''))
    await look()
    expect(row(name)?.refusal).toBe('فایل نیمه‌کاره ماند (END ندارد)')
  })

  it('a control in it never reaches the row; and put right, the same name is READY', async () => {
    const name = put(planFile('121000'), blockText(['pl\u0001ay: x']))
    await look()
    expect(row(name)?.refusal).toBe('line 9: not a «key: value» line: pl\uFFFDay: x')
    put(name, blockText(), 20)
    await look(10)
    expect(states()).toEqual({ [name]: 'READY' })
  })

  it('half written and under ten seconds old, it waits with no row, and is read once it is whole', async () => {
    const name = put(planFile('121200'), blockText().replace('END\n', ''), 9)
    await look()
    expect(states()).toEqual({})
    put(name, blockText(), 0)
    await look()
    expect(states()).toEqual({ [name]: 'READY' })
  })
})

describe('whose it is', () => {
  it('another login’s is OTHER_LOGIN, and is judged again once that account’s door is open', async () => {
    const other = seedScanAccount(temp.db, { name: 'Other' }, OTHER)
    const name = put(planFile('121000'), blockText([], OTHER))
    await look()
    expect(row(name)).toMatchObject({ state: 'OTHER_LOGIN', account_id: null })
    await look(5)
    expect(row(name)?.state).toBe('OTHER_LOGIN')
    openFileDoor(temp.db, other.id, inbox)
    await look(10)
    expect(row(name)).toMatchObject({ state: 'READY', account_id: other.id })
    expect((await view(10)).ready).toEqual([])
    expect((await view(10, other.id)).ready).toHaveLength(1)
  })

  it('with the switch off nothing is read, and nothing is given; never in the simulator', async () => {
    const name = put(planFile('121000'), blockText())
    setDoorSwitch(temp.db, account.id, { door: 'files', on: false })
    await look()
    expect(await view()).toMatchObject({ on: false, ready: [] })
    openFileDoor(temp.db, account.id, inbox)
    await look(0, readerOf(true))
    expect(states()).toEqual({})
    await look()
    expect(states()).toEqual({ [name]: 'READY' })
    expect(await view(0, account.id, true)).toMatchObject({ on: false, ready: [] })
  })

  it('an account whose own switch is off has no file read, while another’s is on', async () => {
    const other = seedScanAccount(temp.db, { name: 'Other' }, OTHER)
    openFileDoor(temp.db, other.id, inbox)
    setDoorSwitch(temp.db, account.id, { door: 'files', on: false })
    const name = put(planFile('121000'), blockText())
    await look()
    expect(states()).toEqual({ [name]: 'OTHER_LOGIN' })
  })

  it('with the broker’s clock not measured today nothing is read, and the page is told', async () => {
    put(planFile('121000', '20261210'), blockText())
    const tomorrow = 24 * 3600
    await look(tomorrow)
    expect(states()).toEqual({})
    expect(await view(tomorrow)).toMatchObject({ on: true, clock: false, ready: [] })
  })
})

describe('what changes while a file is being read', () => {
  /** A look begun, and the change made before its first file has been read. */
  async function during(change: () => void, later = 0): Promise<void> {
    reader.look(new Date(NOW_MS + later * 1000))
    change()
    await reader.idle()
  }

  it('the switch turned off: the look stops, no row is written, and a ready one stays as it was', async () => {
    const ready = put(planFile('120800'), blockText())
    await look()
    put(ready, blockText(['note: another']), 5)
    put(planFile('120900'), 'good morning')
    put(planFile('121000'), blockText(['note: third']))
    await during(() => { setDoorSwitch(temp.db, account.id, { door: 'files', on: false }) }, 10)
    expect(states()).toEqual({ [ready]: 'READY' })
    expect(row(ready)?.block_sha256).toBe(shaOf(blockText()))
  })

  it('the switch turned off with the file already open: nothing is written of it', async () => {
    put(planFile('121000'), 'good morning')
    const open = fs.promises.open.bind(fs.promises)
    const opening = vi.spyOn(fs.promises, 'open').mockImplementationOnce((...of) => {
      setDoorSwitch(temp.db, account.id, { door: 'files', on: false })
      return open(...of)
    })
    await look()
    expect(opening).toHaveBeenCalledTimes(1)
    opening.mockRestore()
    expect(states()).toEqual({})
  })

  it('a plan made of it: never written over', async () => {
    const name = put(planFile('121000'), blockText())
    await look()
    put(name, blockText(['note: another']), 5)
    await during(() => { takeInboxRow(temp.db, { blockSha: shaOf(blockText()), card: plan() }) }, 10)
    expect(row(name)).toMatchObject({ state: 'TAKEN', block_sha256: shaOf(blockText()) })
  })

  it('its account deleted: nothing is written, and nothing thrown', async () => {
    put(planFile('121000'), blockText())
    await during(() => { temp.db.prepare('DELETE FROM accounts WHERE id = ?').run(account.id) })
    expect([states(), logged]).toEqual([{}, []])
  })
})

describe('its time', () => {
  it('passed when it is read: LAPSED, never offered', async () => {
    const name = put(planFile('121000'), blockText(['expiry_broker: 2026-12-09 12:12:00']))
    await look()
    expect(row(name)).toMatchObject({ state: 'LAPSED', account_id: account.id })
  })

  it('passed later: LAPSED at the next look, after a restart too', async () => {
    const name = put(planFile('121000'), blockText(['expiry_broker: 2026-12-09 12:20:00']))
    await look()
    await look(400)
    expect(states()).toEqual({ [name]: 'READY' })
    await look(475, readerOf())
    expect(states()).toEqual({ [name]: 'LAPSED' })
  })

  it('the broker’s next day: a ready one lapses', async () => {
    const name = put(planFile('121000'), blockText())
    await look()
    recordOffset(temp.db, { account_id: account.id, login: Number(account.mt5_account_number), broker_day: '2026-12-10', offset_minutes: OFFSET, measured_at: '2026-12-10T07:00:00+03:30' })
    await look(24 * 3600)
    expect(states()).toEqual({ [name]: 'LAPSED' })
  })
})

describe('the folder', () => {
  it('with more than 500 entries is not read, and the page is told', async () => {
    put(planFile('121000'), blockText())
    for (let index = 0; index < INBOX_FOLDER_MAX; index += 1) put(`other-${String(index)}.txt`, '')
    await look()
    expect(states()).toEqual({})
    expect(await view()).toMatchObject({ too_full: true })
  })

  it('gives a look twenty files, and the rest to the next', async () => {
    for (let index = 0; index <= INBOX_READS_A_LOOK; index += 1) put(planFile(`1100${String(index).padStart(2, '0')}`), blockText([`note: ${String(index)}`]))
    await look()
    expect(Object.keys(states())).toHaveLength(INBOX_READS_A_LOOK)
    await look(5)
    expect(Object.keys(states())).toHaveLength(INBOX_READS_A_LOOK + 1)
  })

  it('one file that cannot be judged does not end the look', async () => {
    const [bad, good] = [put(planFile('120900'), blockText(['note: bad'])), put(planFile('121000'), blockText())]
    temp.db.exec(`CREATE TEMP TRIGGER bad BEFORE INSERT ON main.plan_inbox WHEN new.file_name = '${bad}' BEGIN SELECT RAISE(ABORT, 'not this one'); END`)
    await look()
    expect(states()).toEqual({ [good]: 'READY' })
    expect(logged).toEqual([`scan: ${bad} was not read — not this one`])
  })

  it('files that cannot be read never use up a look: they are asked last', async () => {
    temp.db.exec("CREATE TEMP TRIGGER bad BEFORE INSERT ON main.plan_inbox WHEN new.file_name GLOB 'plan-20261209-11*' BEGIN SELECT RAISE(ABORT, 'not this one'); END")
    for (let index = 0; index < INBOX_READS_A_LOOK; index += 1) put(planFile(`1100${String(index).padStart(2, '0')}`), blockText([`note: ${String(index)}`]))
    const good = put(planFile('121000'), blockText())
    await look()
    expect(states()).toEqual({})
    await look(5)
    expect(states()).toEqual({ [good]: 'READY' })
  })

  it('that cannot be listed is logged, never thrown', async () => {
    put(planFile('121000'), blockText())
    const listing = vi.spyOn(fs.promises, 'opendir').mockRejectedValueOnce(Object.assign(new Error('not permitted'), { code: 'EPERM' }))
    await look()
    listing.mockRestore()
    expect([states(), logged]).toEqual([{}, ['scan: the plan folder was not listed — not permitted']])
  })

  it('a file with a second name, and a folder that is a junction elsewhere, are never opened', async () => {
    const name = put(planFile('121000'), blockText())
    fs.linkSync(path.join(inbox, name), path.join(exportRoot.root, 'second.txt'))
    await look()
    expect([states(), logged]).toEqual([{}, []]) // not even tried
    const [away, planted] = [makeExportRoot(), makeExportRoot()]
    try {
      leave(path.join(away.root, 'there'), planFile('121000'), blockText(), NOW_MS)
      fs.symlinkSync(path.join(away.root, 'there'), path.join(planted.root, 'plan-inbox'), 'junction')
      openFileDoor(temp.db, account.id, path.join(planted.root, 'plan-inbox'))
      await look(0, readerOf(false, planted.root))
      expect(states()).toEqual({})
    } finally {
      planted.cleanup()
      away.cleanup()
    }
  })
})

describe('«کنار گذاشتن»', () => {
  it('sets a ready one aside for good, and refuses any other: another account’s, one set aside, a name that is no plan file’s', async () => {
    const other = seedScanAccount(temp.db, { name: 'Other' }, OTHER)
    const name = put(planFile('121000'), blockText())
    await look()
    openFileDoor(temp.db, other.id, inbox)
    expect((await dismiss(name, other.id)).status).toBe(409)
    expect((await dismiss(name)).status).toBe(200)
    expect(await view()).toMatchObject({ ready: [], counts: { ready: 0 } })
    expect((await dismiss(name)).status).toBe(409)
    expect((await dismiss('plan.txt')).status).toBe(400)
    expect((await dismiss(name, crypto.randomUUID())).status).toBe(404)
    await look(5)
    expect(states()).toEqual({ [name]: 'DISMISSED' })
  })
})
