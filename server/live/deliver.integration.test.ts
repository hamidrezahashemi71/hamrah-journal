import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { ACK_GRACE_SECONDS } from '../../shared/live-guard/notify/plan-pushes.ts'
import { LINE_TTL_SECONDS, parseQueue, parseSent, QUEUE_FILE, QUEUE_HEADER, readerFileOf, sentFileOf } from '../../shared/live-guard/notify/queue-line.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { AlertEvent } from '../../shared/schemas/alert-event.ts'
import { PUSH_UNSENT } from '../../shared/schemas/alert-push.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordAlert } from '../repository/alert-events.ts'
import { listAllPushes } from '../repository/alert-pushes.ts'
import { muteToday } from '../repository/telegram-skips.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createDelivery, TOAST_TITLE, type Deliver } from './deliver.ts'
import { createNotifyFiles, notifyFolder } from './notify-files.ts'

/**
 * **An alert's way out, end to end against a real database and real files** (5L-A-2): the journal's side is the real
 * `createDelivery` over a temporary Common folder; the recorder EA is `FakeRecorder` below, which follows the same
 * three-file protocol the MQL5 does — no test can run MQL5, so this is where "sent once" is proved for the journal's
 * half, and the EA's half is the owner's check (V3b, V6, the idempotency step).
 *
 * Red-proofs, each against this file alone (eleven): the expiry asked before the acknowledgements are read; the line
 * appended before the row is marked; a level-1 alert given a push; the toast raised on every tick an alert stays
 * open; another login's acknowledgements, and its heartbeat, read as this one's; acknowledgements not read; a refusal
 * stored without its code; the queue rewritten instead of appended to; the folder created where no Common folder is;
 * a file outside the folder read — each turned a case below red. After the review (D-402), eight more: only the
 * watched account settled; a push opened only from the tick's hand; a level-1 or an old alert given a row; a late
 * acknowledgement ignored, or turning a refusal into sent; an empty heartbeat read as silence.
 */
const LOGIN = 53_196_379
const START = Date.parse('2026-10-12T12:00:00+03:30')

let temp: TempDb
let common: string
let folder: string
let account: Account
let clock: number
let toasts: string[]
let reports: unknown[]
let serial: number

beforeEach(() => {
  temp = makeTempDb()
  common = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-common-'))
  folder = path.join(common, 'Files', 'HamrahJournal')
  fs.mkdirSync(path.dirname(folder))
  account = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN }))
  clock = START
  toasts = []
  reports = []
  serial = 0
})
afterEach(() => {
  temp.cleanup()
  fs.rmSync(common, { recursive: true, force: true })
})

const now = (): Date => new Date(clock)
const pass = (seconds: number): void => void (clock += seconds * 1000)
const lineId = (): string => `11111111-0000-4000-8000-${String((serial += 1)).padStart(12, '0')}`
const alertId = (): string => `aaaaaaaa-0000-4000-8000-${String((serial += 1)).padStart(12, '0')}`

/** The journal, as a process: making another one over the same database and folder is a restart. */
const journal = (files = createNotifyFiles(folder)): Deliver =>
  createDelivery({ db: temp.db, files, toast: (title, text) => void toasts.push(`${title}: ${text}`), newId: lineId, report: (cause) => void reports.push(cause) })

/** An alert the guard just stored, as the tick hands it on. */
function fire(overrides: Partial<AlertEvent> = {}): AlertEvent {
  const alert: AlertEvent = {
    id: alertId(), account_id: account.id, rule: 'R3', level: 2, subject: `POSITION:${String(386_000_000 + serial)}`, step: 0,
    broker_day: '2026-10-12', broker_time: '2026-10-12T11:30:00', day: '2026-10-12', occurred_at: nowIsoWithOffset(now()),
    measured: { symbol: 'XAUUSD', seconds_without_stop: 60 }, ...overrides,
  }
  expect(recordAlert(temp.db, alert)).toBe(true)
  return alert
}
const tick = (deliver: Deliver, fired: AlertEvent[] = []) => deliver({ watched: { account, login: LOGIN }, fired, now: now() })
const pushOf = (alert: AlertEvent) => listAllPushes(temp.db).find((push) => push.alert_id === alert.id)
const queueText = (): string => (fs.existsSync(path.join(folder, QUEUE_FILE)) ? fs.readFileSync(path.join(folder, QUEUE_FILE), 'latin1') : '')

/**
 * **The recorder EA's half of the protocol, as the MQL5 does it**: it knows only its login; at start it loads the line
 * ids it already acknowledged **or claimed**; each pass it writes its heartbeat, then takes one line that is its own,
 * not dealt with and not past `not_after`: it writes its claim, sends, and acknowledges. `dieAfter` stops it where a
 * terminal that closes would: after the claim, or after the push.
 */
class FakeRecorder {
  readonly phone: string[] = []
  readonly terminalAlerts: string[] = []
  private readonly done: Set<string>
  private readonly login: number
  private readonly refuseWith: number
  private readonly dieAfter: 'claim' | 'push' | null
  constructor(login: number = LOGIN, refuseWith: number = 0, dieAfter: 'claim' | 'push' | null = null) {
    this.login = login
    this.refuseWith = refuseWith
    this.dieAfter = dieAfter
    fs.mkdirSync(folder, { recursive: true })
    const sent = path.join(folder, sentFileOf(login))
    const text = fs.existsSync(sent) ? fs.readFileSync(sent, 'latin1') : ''
    const claimed = text.split('\r\n').map((line) => line.split(',')).filter((fields) => fields.length === 3 && fields[2] === 'claim').map((fields) => fields[1] ?? '')
    this.done = new Set([...parseSent(text).map((ack) => ack.line_id), ...claimed])
  }
  pass(): void {
    const nowUnix = Math.floor(clock / 1000)
    fs.writeFileSync(path.join(folder, readerFileOf(this.login)), `v1,${String(nowUnix)}\r\n`)
    const next = parseQueue(queueText()).find((line) => line.login === this.login && !this.done.has(line.line_id) && nowUnix <= line.not_after_unix)
    if (next === undefined) return
    fs.appendFileSync(path.join(folder, sentFileOf(this.login)), `v1,${next.line_id},claim\r\n`)
    if (this.dieAfter === 'claim') return
    const pushed = this.refuseWith === 0
    if (pushed) this.phone.push(next.text)
    if (this.dieAfter === 'push') return
    if (next.level === 3) this.terminalAlerts.push(next.text)
    fs.appendFileSync(path.join(folder, sentFileOf(this.login)), `v1,${next.line_id},${pushed ? '1' : '0'},${String(this.refuseWith)},${next.level === 3 ? '1' : '0'}\r\n`)
    this.done.add(next.line_id)
  }
}

describe('a level-2 alert goes out once', () => {
  it('is one toast and one queue line; the recorder pushes it, and the journal then knows it was sent', () => {
    const recorder = new FakeRecorder()
    recorder.pass()
    const deliver = journal()
    const alert = fire()

    expect(tick(deliver, [alert])).toBe('answering')
    expect(toasts).toEqual([`${TOAST_TITLE}: Hamrah L2: R3 XAUUSD has no stop for 1 min`])
    expect(queueText().startsWith(`${QUEUE_HEADER}\r\n`)).toBe(true)
    expect(parseQueue(queueText())).toEqual([
      { line_id: expect.any(String) as string, login: LOGIN, level: 2, not_after_unix: Math.floor(START / 1000) + LINE_TTL_SECONDS, text: 'Hamrah L2: R3 XAUUSD has no stop for 1 min' },
    ])
    expect(pushOf(alert)).toMatchObject({ state: 'queued', error_code: null })

    pass(5)
    recorder.pass()
    expect(recorder.phone).toEqual(['Hamrah L2: R3 XAUUSD has no stop for 1 min'])
    expect(recorder.terminalAlerts).toEqual([])
    tick(deliver)
    expect(pushOf(alert)).toMatchObject({ state: 'sent' })

    // And then nothing more, however long both keep running.
    for (let again = 0; again < 5; again += 1) {
      pass(5)
      recorder.pass()
      tick(deliver)
    }
    expect(recorder.phone).toHaveLength(1)
    expect(parseQueue(queueText())).toHaveLength(1)
    expect(toasts).toHaveLength(1)
  })

  it('gives a level-1 alert no push, no toast and no line; a level-3 one also raises the terminal’s alert', () => {
    const recorder = new FakeRecorder()
    recorder.pass()
    const deliver = journal()
    const quiet = fire({ rule: 'R6', level: 1, subject: '', step: 4, measured: { trades: 4, max_trades_per_day: 3 } })
    tick(deliver, [quiet])
    expect(listAllPushes(temp.db)).toEqual([])
    expect(toasts).toEqual([])
    expect(queueText()).toBe('')

    const loud = fire({ rule: 'R1', level: 3, subject: '', step: 100, measured: { day_pnl_minor: -20_100, limit_minor: 20_100 } })
    tick(deliver, [loud])
    recorder.pass()
    expect(recorder.terminalAlerts).toEqual(['Hamrah L3: R1 daily loss at 100% of your limit - 201.00 USD of 201.00 USD'])
    expect(recorder.phone).toEqual(recorder.terminalAlerts)
  })

  it('puts the alerts of one tick into one line and one toast', () => {
    const recorder = new FakeRecorder()
    recorder.pass()
    const deliver = journal()
    const both = [fire(), fire({ rule: 'R1', level: 3, subject: '', step: 100, measured: { day_pnl_minor: -20_100, limit_minor: 20_100 } })]
    tick(deliver, both)
    expect(parseQueue(queueText())).toHaveLength(1)
    expect(toasts).toHaveLength(1)
    recorder.pass()
    tick(deliver)
    expect(both.map((alert) => pushOf(alert)?.state)).toEqual(['sent', 'sent'])
    expect(new Set(both.map((alert) => pushOf(alert)?.line_id)).size).toBe(1)
  })
})

describe('sent once, across a restart of either side', () => {
  it('a journal restarted with a line queued writes no second line, and a recorder restarted sends nothing twice', () => {
    new FakeRecorder().pass()
    const alert = fire()
    tick(journal(), [alert])

    pass(5)
    const restarted = journal()
    tick(restarted)
    expect(parseQueue(queueText())).toHaveLength(1)
    expect(toasts).toHaveLength(1)

    const recorder = new FakeRecorder()
    recorder.pass()
    expect(recorder.phone).toHaveLength(1)
    const recorderAgain = new FakeRecorder()
    recorderAgain.pass()
    recorderAgain.pass()
    expect(recorderAgain.phone).toEqual([])

    tick(journal())
    expect(pushOf(alert)).toMatchObject({ state: 'sent' })
    expect(parseSent(fs.readFileSync(path.join(folder, sentFileOf(LOGIN)), 'latin1'))).toHaveLength(1)
  })

  /**
   * `data-integrity-reviewer`, MODERATE: the terminal closes after the push went out and before its acknowledgement
   * is on disk. Without the claim the next start would push the line again. With it nothing is pushed twice, and the
   * journal shows the alert as unsent — a push he may have received, said as not sent: the safe side of the two.
   */
  it.each(['claim', 'push'] as const)('a recorder that dies after the %s never pushes that line again, and the alert ends as unsent', (dieAfter) => {
    const dying = new FakeRecorder(LOGIN, 0, dieAfter)
    dying.pass()
    const deliver = journal()
    const alert = fire()
    tick(deliver, [alert])
    dying.pass()
    expect(dying.phone).toHaveLength(dieAfter === 'push' ? 1 : 0)

    const restarted = new FakeRecorder()
    for (let again = 0; again < 3; again += 1) {
      pass(5)
      restarted.pass()
      tick(deliver)
    }
    expect(restarted.phone).toEqual([])
    expect(pushOf(alert)).toMatchObject({ state: 'queued' })
    pass(LINE_TTL_SECONDS + ACK_GRACE_SECONDS)
    tick(deliver)
    expect(pushOf(alert)).toMatchObject({ state: 'unsent', error_code: PUSH_UNSENT.expired })
  })

  /** The journal was down while the recorder sent it. Asked in the wrong order, this line would read as expired. */
  it('reads the acknowledgement before it asks whether the line expired', () => {
    const recorder = new FakeRecorder()
    recorder.pass()
    const alert = fire()
    tick(journal(), [alert])
    pass(5)
    recorder.pass()
    expect(recorder.phone).toHaveLength(1)

    pass(3_600)
    tick(journal())
    expect(pushOf(alert)).toMatchObject({ state: 'sent', error_code: null })
  })

  it('a recorder on another login never sends this login’s line, and its acknowledgements are not read for this one', () => {
    new FakeRecorder().pass()
    const other = new FakeRecorder(96_938)
    const alert = fire()
    const deliver = journal()
    tick(deliver, [alert])
    other.pass()
    expect(other.phone).toEqual([])
    // Even a line id forged into the other login's file does not settle ours.
    fs.appendFileSync(path.join(folder, sentFileOf(96_938)), `v1,${pushOf(alert)?.line_id ?? ''},1,0,0\r\n`)
    tick(deliver)
    expect(pushOf(alert)).toMatchObject({ state: 'queued' })
  })
})

describe('an alert that cannot go out stays visible as unsent', () => {
  it('keeps MetaTrader’s code when the terminal refuses the push', () => {
    const recorder = new FakeRecorder(LOGIN, 4517)
    recorder.pass()
    const deliver = journal()
    const alert = fire({ rule: 'R1', level: 3, subject: '', step: 100, measured: { day_pnl_minor: -20_100, limit_minor: 20_100 } })
    tick(deliver, [alert])
    recorder.pass()
    tick(deliver)
    expect(pushOf(alert)).toMatchObject({ state: 'unsent', error_code: 4517 })
    // The terminal's own alert was still raised: the two do not depend on each other.
    expect(recorder.terminalAlerts).toHaveLength(1)
  })

  it('gives a line up after ten minutes and the grace, and a recorder that comes back does not send it', () => {
    new FakeRecorder().pass()
    const deliver = journal()
    const alert = fire()
    tick(deliver, [alert])

    pass(LINE_TTL_SECONDS + ACK_GRACE_SECONDS)
    tick(deliver)
    expect(pushOf(alert)).toMatchObject({ state: 'queued' })
    pass(1)
    expect(tick(deliver)).toBe('silent')
    expect(pushOf(alert)).toMatchObject({ state: 'unsent', error_code: PUSH_UNSENT.expired })

    const back = new FakeRecorder()
    back.pass()
    tick(deliver)
    expect(back.phone).toEqual([])
    expect(pushOf(alert)).toMatchObject({ state: 'unsent' })
    expect(parseQueue(queueText())).toHaveLength(1)
  })

  it('waits for a recorder that fell silent, sends when it is back inside ten minutes, and gives up after them', () => {
    const recorder = new FakeRecorder()
    recorder.pass()
    pass(60)
    const deliver = journal()
    const soon = fire()
    expect(tick(deliver, [soon])).toBe('silent')
    expect(pushOf(soon)).toMatchObject({ state: 'pending' })
    expect(queueText()).toBe('')

    pass(120)
    recorder.pass()
    expect(tick(deliver)).toBe('answering')
    recorder.pass()
    tick(deliver)
    expect(pushOf(soon)).toMatchObject({ state: 'sent' })

    pass(60)
    const never = fire()
    tick(deliver, [never])
    pass(LINE_TTL_SECONDS + 1)
    tick(deliver)
    expect(pushOf(never)).toMatchObject({ state: 'unsent', error_code: PUSH_UNSENT.readerSilent, line_id: null })
    recorder.pass()
    tick(deliver)
    expect(recorder.phone).toHaveLength(1)
  })

  /** FeneCup: expert advisors are forbidden, so no recorder file has ever existed for the login. */
  it('on an account with no recorder is unsent at once for that reason, writes no queue, and still shows the toast', () => {
    const deliver = journal()
    const alert = fire({ rule: 'R1', level: 3, subject: '', step: 100, measured: { day_pnl_minor: -20_100, limit_minor: 20_100 } })
    expect(tick(deliver, [alert])).toBe('never')
    expect(pushOf(alert)).toEqual({ alert_id: alert.id, state: 'unsent', line_id: null, error_code: PUSH_UNSENT.noReader, updated_at: nowIsoWithOffset(now()) })
    expect(fs.existsSync(folder)).toBe(false)
    expect(toasts).toHaveLength(1)
    // Another login's recorder on the same machine changes nothing for this one.
    new FakeRecorder(96_938).pass()
    expect(tick(deliver, [])).toBe('never')
  })

  it('never writes a line twice when the append fails: the row stays queued, expires, and is shown', () => {
    new FakeRecorder().pass()
    const real = createNotifyFiles(folder)
    const deliver = journal({ read: (name) => real.read(name), appendQueue: () => { throw new Error('EBUSY') } })
    const alert = fire()
    tick(deliver, [alert])
    expect(reports).toHaveLength(1)
    expect(pushOf(alert)).toMatchObject({ state: 'queued' })

    pass(5)
    const mended = journal()
    tick(mended)
    expect(queueText()).toBe('')
    pass(LINE_TTL_SECONDS + ACK_GRACE_SECONDS)
    tick(mended)
    expect(pushOf(alert)).toMatchObject({ state: 'unsent', error_code: PUSH_UNSENT.expired })
  })
})

/**
 * `data-integrity-reviewer`, SEVERE: the tick delivers for the account MetaTrader is on. An alert of another account —
 * the one he was on a minute ago — must still settle, or it sits `queued` for good and the day view says nothing.
 */
describe('an alert of an account MetaTrader is no longer on still settles', () => {
  const OTHER = 96_938
  const switchTo = () => createAccount(temp.db, makeAccount({ mt5_account_number: OTHER }))

  it('expires a queued line of the account he left, while the guard watches another', () => {
    new FakeRecorder().pass()
    const deliver = journal()
    const alert = fire()
    tick(deliver, [alert])
    expect(pushOf(alert)).toMatchObject({ state: 'queued' })

    const other = switchTo()
    pass(LINE_TTL_SECONDS + ACK_GRACE_SECONDS + 1)
    expect(deliver({ watched: { account: other, login: OTHER }, fired: [], now: now() })).toBe('never')
    expect(pushOf(alert)).toMatchObject({ state: 'unsent', error_code: PUSH_UNSENT.expired })
  })

  it('takes the acknowledgement of the account he left, and settles with no terminal at all', () => {
    const recorder = new FakeRecorder()
    recorder.pass()
    const deliver = journal()
    const sent = fire()
    tick(deliver, [sent])
    pass(5)
    recorder.pass()
    const other = switchTo()
    deliver({ watched: { account: other, login: OTHER }, fired: [], now: now() })
    expect(pushOf(sent)).toMatchObject({ state: 'sent' })

    // MetaTrader closed: nothing is watched, and a pending alert still ends as unsent, with why.
    pass(60)
    const waiting = fire()
    tick(deliver, [waiting])
    expect(pushOf(waiting)).toMatchObject({ state: 'pending' })
    pass(LINE_TTL_SECONDS + 1)
    expect(deliver({ watched: null, fired: [], now: now() })).toBe('never')
    expect(pushOf(waiting)).toMatchObject({ state: 'unsent', error_code: PUSH_UNSENT.readerSilent })
  })

  /** MODERATE: the process died between storing the alert and opening its push. The next tick hands on nothing new. */
  it('opens the push of a stored alert that has none, without being handed it — and never for a level-1 or an old one', () => {
    new FakeRecorder().pass()
    const deliver = journal()
    const orphan = fire()
    const quiet = fire({ rule: 'R6', level: 1, subject: '', step: 4, measured: { trades: 4, max_trades_per_day: 3 } })
    const old = fire({ subject: 'POSITION:1', occurred_at: nowIsoWithOffset(new Date(clock - (LINE_TTL_SECONDS + 1) * 1000)) })
    tick(deliver, [])
    expect(pushOf(orphan)).toMatchObject({ state: 'queued' })
    expect(pushOf(quiet)).toBeUndefined()
    expect(pushOf(old)).toBeUndefined()
    // Not handed on, so no toast: the toast is for what this tick stored.
    expect(toasts).toEqual([])
  })

  /** MINOR: the line was given up, and its acknowledgement then turned up. The phone got it; the record says so. */
  it('corrects a line given up as expired when its acknowledgement arrives late, and never one MetaTrader refused', () => {
    new FakeRecorder().pass()
    const deliver = journal()
    const late = fire()
    tick(deliver, [late])
    const line = pushOf(late)?.line_id ?? ''
    pass(LINE_TTL_SECONDS + ACK_GRACE_SECONDS + 1)
    tick(deliver)
    expect(pushOf(late)).toMatchObject({ state: 'unsent', error_code: PUSH_UNSENT.expired })
    fs.appendFileSync(path.join(folder, sentFileOf(LOGIN)), `v1,${line},1,0,0\r\n`)
    pass(5)
    tick(deliver)
    expect(pushOf(late)).toMatchObject({ state: 'sent', error_code: null })

    new FakeRecorder().pass()
    const refused = fire()
    tick(deliver, [refused])
    const refusedLine = pushOf(refused)?.line_id ?? ''
    fs.appendFileSync(path.join(folder, sentFileOf(LOGIN)), `v1,${refusedLine},0,4517,0\r\nv1,${refusedLine},1,0,0\r\n`)
    tick(deliver)
    expect(pushOf(refused)).toMatchObject({ state: 'unsent', error_code: 4517 })
  })

  it('keeps the recorder’s last known state when its heartbeat is caught mid-rewrite, empty', () => {
    const recorder = new FakeRecorder()
    recorder.pass()
    const deliver = journal()
    expect(tick(deliver)).toBe('answering')
    fs.writeFileSync(path.join(folder, readerFileOf(LOGIN)), '')
    expect(tick(deliver)).toBe('answering')
  })
})

describe('the Common folder', () => {
  it('is found under this process’s APPDATA, and nowhere when that is unset', () => {
    expect(notifyFolder({ APPDATA: 'C:\\Users\\x\\AppData\\Roaming' })).toBe(path.join('C:\\Users\\x\\AppData\\Roaming', 'MetaQuotes', 'Terminal', 'Common', 'Files', 'HamrahJournal'))
    expect(notifyFolder({})).toBeNull()
    expect(notifyFolder({ APPDATA: '  ' })).toBeNull()
  })

  it('creates the recorder’s folder only inside a Common folder that exists, and appends without ever truncating', () => {
    const files = createNotifyFiles(folder)
    files.appendQueue('v1,a,1,2,3,first,end\r\n')
    files.appendQueue('v1,b,1,2,3,second,end\r\n')
    expect(queueText()).toBe(`${QUEUE_HEADER}\r\nv1,a,1,2,3,first,end\r\nv1,b,1,2,3,second,end\r\n`)

    const nowhere = path.join(common, 'no-metatrader', 'Files', 'HamrahJournal')
    expect(() => { createNotifyFiles(nowhere).appendQueue('v1,a,1,2,3,x\r\n') }).toThrow(/Common folder/)
    expect(fs.existsSync(path.join(common, 'no-metatrader'))).toBe(false)
    expect(() => { createNotifyFiles(null).appendQueue('x') }).toThrow(/Common folder/)
  })

  it('answers null for a file that is not there, and reads only inside its folder', () => {
    const files = createNotifyFiles(folder)
    expect(files.read(QUEUE_FILE)).toBeNull()
    expect(createNotifyFiles(null).read(QUEUE_FILE)).toBeNull()
    fs.writeFileSync(path.join(common, 'outside.csv'), 'secret')
    expect(files.read('..\\..\\outside.csv')).toBeNull()
  })
})

/**
 * **One silence, everywhere** (UX-8 B1, D-981): «ساکت تا پایان روز» on an alert's rule and subject for its broker day —
 * the same key Telegram's gate reads — and the next firing of it raises no Windows toast and opens no push for his
 * phone; another subject, or another day, is untouched. Red-proof, this file alone: the mute's clause taken out of
 * `openMissingPushes` and the toast's filter — both red.
 */
describe('a silenced alert', () => {
  it('raises no toast and opens no push; one of another subject still does both', () => {
    const silenced = fire({ subject: 'POSITION:386000001' })
    muteToday(temp.db, silenced, nowIsoWithOffset(now()))
    const deliver = journal()
    const again = fire({ subject: 'POSITION:386000001', step: 1 })
    tick(deliver, [again])
    expect(toasts).toEqual([])
    expect(pushOf(again)).toBeUndefined()
    const other = fire({ subject: 'POSITION:386000002' })
    tick(deliver, [other])
    expect(toasts).toHaveLength(1)
    expect(pushOf(other)?.state).toBeDefined()
  })
})