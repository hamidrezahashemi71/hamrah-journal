import { describe, expect, it } from 'vitest'

import { PUSH_UNSENT } from '../../schemas/alert-push.ts'
import { RULE_IDS } from '../facts.ts'
import { ACK_GRACE_SECONDS, LINES_PER_MINUTE, planPushes, readerState, type OpenPush } from './plan-pushes.ts'
import { coalesce, pushSentence, type PushAlert } from './push-text.ts'
import { formatQueueLine, LINE_TTL_SECONDS, parseQueue, parseReader, parseSent, pushSafe, QUEUE_HEADER, type QueueLine } from './queue-line.ts'

/**
 * **The notify queue's pure half** (5L-A-2): the words of a push, the three files' lines, and the plan that keeps the
 * journal under MetaTrader's limit without dropping an alert.
 *
 * Red-proofs, each against this file alone (nine): the minute's budget not counted; what does not fit cut off
 * uncounted; the level-3 alert not put first; a pending alert queued with no recorder; a stale pending alert still
 * queued; a line expired before its grace; an unfinished line read as a line; a comma let through into the text; an
 * empty heartbeat read as "no recorder" — each turned a case below red.
 */
const NOW = 1_791_300_000
const LOGIN = 53_196_379

const r3: PushAlert = { rule: 'R3', level: 2, step: 1, measured: { symbol: 'XAUUSD', volume_lots_hundredths: 5, seconds_without_stop: 120 } }
const r1: PushAlert = { rule: 'R1', level: 3, step: 100, measured: { day_pnl_minor: -1_020_150, limit_minor: 1_020_000 } }

describe('the words of a push', () => {
  it('says each rule in short English, with its own figures', () => {
    const say = (rule: string, measured: PushAlert['measured'], step = 0): string => pushSentence({ rule, level: 2, step, measured }, 'USD')
    expect(say('R1', r1.measured, 100)).toBe('R1 daily loss at 100% of your limit - 10201.50 USD of 10200.00 USD')
    expect(say('R2', { symbol: 'XAUUSD', volume_lots_hundredths: 110 })).toBe('R2 XAUUSD 1.10 lot opened after the daily limit')
    expect(say('R3', r3.measured)).toBe('R3 XAUUSD has no stop for 2 min')
    expect(say('R3', { symbol: 'XAUUSD', seconds_without_stop: 45 })).toBe('R3 XAUUSD has no stop for 45 s')
    expect(say('R4', { symbol: 'XAUUSD', direction: 'SHORT', risk_minor: 19_050, limit_minor: 10_000 })).toBe('R4 XAUUSD short risk 190.50 USD is over 100.00 USD')
    expect(say('R5', { symbol: 'XAUUSD', seconds_after_loss: 899, loss_minor: -4_035 })).toBe('R5 XAUUSD opened 14 min after a loss of 40.35 USD')
    expect(say('R6', { trades: 2, max_trades_per_day: 2 })).toBe('R6 trade 2 of 2 - the day is over')
    expect(say('R6', { trades: 4, max_trades_per_day: 3 })).toBe('R6 trade 4 today - over your maximum of 3')
    expect(say('R29', { mood: 'GREEDY', mood_at: '2026-10-21T07:42:00.000Z' })).toBe('R29 mood Greedy logged - per Q1 the day is over')
    expect(say('R7', { symbol: 'XAUUSD', local_minute: 530, allowed_from_minute: 540, allowed_to_minute: 1_260 })).toBe('R7 XAUUSD opened at 08:50 outside 09:00-21:00')
    expect(say('R8', { drawdown_minor: 30_900, peak_balance_minor: 1_030_000 })).toBe('R8 equity is 309.00 USD below the peak of 10300.00 USD')
    expect(say('R9', { used_minor: 250_000, budget_minor: 200_000 })).toBe('R9 risk used 2500.00 USD is over your daily risk budget 2000.00 USD')
    expect(say('R10', { symbol: 'XAUUSD', leg_index: 2, legs_at_risk: 1 })).toBe('R10 XAUUSD leg 2 added while an earlier leg is not at break-even')
    expect(say('R11', { symbol: 'XAUUSD', leg_index: 2, risk_minor: 51_200, allowed_risk_minor: 50_000 })).toBe('R11 XAUUSD leg 2 risks 512.00 USD - the formula allows 500.00 USD')
    expect(say('R11', { symbol: 'XAUUSD', leg_index: 1, risk_minor: 94_000, exit_cost_minor: 6_580, allowed_risk_minor: 100_000 })).toBe('R11 XAUUSD leg 1 risks 1005.80 USD - the formula allows 1000.00 USD')
    expect(say('R12', { symbol: 'XAUUSD', adds: 3, max_adds: 2 })).toBe('R12 XAUUSD add 3 - your maximum is 2')
    expect(say('R13', { day_pnl_minor: 201_000, lock_level_minor: 100_000 })).toBe('R13 profit lock - the day is up 2010.00 USD. No new entries - move stops to keep 1000.00 USD')
    expect(say('R13a', { secured_minor: -5_000, lock_level_minor: 100_000 })).toBe('R13a profit lock - your stops do not keep 1000.00 USD yet')
    expect(say('R13b', { symbol: 'XAUUSD', volume_lots_hundredths: 10 })).toBe('R13b XAUUSD 0.10 lot opened after the profit lock')
    expect(say('R14', { open_positions: 2, seconds_left: 900 })).toBe('R14 2 open 15 min before the broker day ends')
    expect(say('R15', { budget_minor: 200_000, risk_per_trade_minor: 100_000, lock_trigger_minor: 200_000, lock_level_minor: 100_000, in_drawdown: 0 }))
      .toBe('R15 today - risk budget 2000.00 USD - per trade 1000.00 USD - profit lock at 2000.00 USD keeps 1000.00 USD')
    expect(say('R15', { budget_minor: 100_000, in_drawdown: 1 })).toBe('R15 today - risk budget 1000.00 USD - in drawdown')
    expect(say('R16', { symbol: 'XAUUSD', price_scale: 100, from_scaled: 414_000, to_scaled: 413_500 })).toBe('R16 XAUUSD stop moved away from price - 4140.00 to 4135.00')
  })

  it('has a sentence for every rule of the guard, names one it does not know, and prints a missing figure as ?', () => {
    for (const rule of RULE_IDS) expect(pushSentence({ rule, level: 2, step: 0, measured: {} }, 'USD')).not.toBe(`${rule} fired`)
    expect(pushSentence({ rule: 'R99', level: 2, step: 0, measured: {} }, 'USD')).toBe('R99 fired')
    // A look that itself failed names no position (5L-B-fix): said as that, not as "? ? was not recorded".
    expect(pushSentence({ rule: 'R19', level: 2, step: 0, measured: { reason: 'recording-failed' } }, 'USD')).toBe('R19 automatic recording did not run - open Sync this day')
    expect(pushSentence({ rule: 'R19', level: 2, step: 0, measured: { symbol: 'XAUUSD', position: 900_000_001, reason: 'fee-charged' } }, 'USD')).toBe(
      'R19 XAUUSD 900000001 was not recorded automatically - open Sync this day',
    )
    expect(pushSentence({ rule: 'R3', level: 2, step: 0, measured: {} }, 'USD')).toBe('R3 ? has no stop for ?')
    // R17 names what is missing on the closed trade's card (session 6); a row from before it names the reason.
    const closed = { symbol: 'XAUUSD', local_minute: 690 }
    expect(pushSentence({ rule: 'R17', level: 2, step: 0, measured: { ...closed, missing: 'reason+setup+adherence' } }, 'USD')).toBe('R17 XAUUSD 11:30 still to do - reason + setup + plan answer')
    expect(pushSentence({ rule: 'R17', level: 2, step: 0, measured: closed }, 'USD')).toBe('R17 XAUUSD 11:30 still to do - reason')
  })

  it('carries nothing a queue line cannot: no comma, no quote, no line break, nothing beyond ASCII, 255 at most', () => {
    expect(pushSafe('XAU"USD",\r\nv1,x — ریسک')).toBe('XAU USD v1 x')
    expect(pushSafe('x'.repeat(300))).toHaveLength(255)
    expect(pushSentence({ rule: 'R3', level: 2, step: 0, measured: { symbol: 'XAU,USD\r\nv1,evil', seconds_without_stop: 60 } }, 'USD')).toBe('R3 XAU USD v1 evil has no stop for 1 min')
  })

  it('puts several alerts into one push, the level-3 one first, and names the line by the highest level', () => {
    expect(coalesce([r3], 'USD')).toEqual({ level: 2, text: 'Hamrah L2: R3 XAUUSD has no stop for 2 min' })
    expect(coalesce([r3, r1], 'USD')).toEqual({
      level: 3, text: 'Hamrah L3: R1 daily loss at 100% of your limit - 10201.50 USD of 10200.00 USD | R3 XAUUSD has no stop for 2 min',
    })
  })

  /** Twelve no-stop alerts cannot fit in 255 characters: the ones left out are counted, and the level-3 one is in. */
  it('counts what does not fit instead of cutting it off, and never leaves the level-3 alert out', () => {
    const many = [...Array.from({ length: 12 }, (_unused, index) => ({ ...r3, measured: { ...r3.measured, symbol: `SYMBOL${String(index)}` } })), r1]
    const { level, text } = coalesce(many, 'USD')
    expect(level).toBe(3)
    expect(text.length).toBeLessThanOrEqual(255)
    expect(text.startsWith('Hamrah L3: R1 daily loss at 100%')).toBe(true)
    const said = text.split(' | ').filter((part) => !part.startsWith('+')).length
    expect(text.endsWith(` | +${String(13 - said)} more`)).toBe(true)
    expect(said).toBeGreaterThan(3)
  })
})

describe('the three files', () => {
  const line: QueueLine = { line_id: '0c4d6b1e-9a3d-4f61-8e2a-5b7f0c1e7f20', login: LOGIN, level: 3, not_after_unix: NOW + 600, text: 'Hamrah L3: R1 daily loss' }

  it('writes a queue line the parser reads back exactly, CRLF-ended', () => {
    const written = formatQueueLine(line)
    expect(written).toBe('v1,0c4d6b1e-9a3d-4f61-8e2a-5b7f0c1e7f20,53196379,3,1791300600,Hamrah L3: R1 daily loss,end\r\n')
    expect(parseQueue(`${QUEUE_HEADER}\r\n${written}`)).toEqual([line])
  })

  it('does not read a line that is still being written, nor one of another shape', () => {
    const whole = formatQueueLine(line)
    expect(parseQueue(whole + whole.slice(0, -2))).toEqual([line])
    expect(parseQueue(whole.slice(0, -2))).toEqual([])
    expect(parseQueue('v1,id,53196379,1,1791300600,level one is never queued,end\r\nv1,id,login,3,1791300600,x,end\r\nv1,id,53196379,3,soon,x,end\r\nv2,id,1,3,1,x,end\r\n')).toEqual([])
    // A comma in the text would be one field too many: the writer never lets one through, and the reader does not guess.
    expect(parseQueue('v1,id,53196379,3,1791300600,one, two,end\r\n')).toEqual([])
    // The EA's own test of a finished line: the last field is the word `end`, whole.
    expect(parseQueue('v1,id,53196379,3,1791300600,cut short\r\nv1,id,53196379,3,1791300600,cut short,en\r\n')).toEqual([])
  })

  it('reads the EA’s acknowledgements: pushed, refused with MetaTrader’s code, and the terminal alert', () => {
    expect(parseSent('#hamrah-notify-sent v1\r\nv1,a,claim\r\nv1,a,1,0,1\r\nv1,b,0,4517,0\r\nv1,c,2,0,0\r\nv1,d,1\r\nv1,f,claim\r\nv1,e,1,0,1')).toEqual([
      { line_id: 'a', pushed: true, error: 0, alerted: true },
      { line_id: 'b', pushed: false, error: 4517, alerted: false },
    ])
  })

  it('reads the heartbeat, and tells an answering recorder from a silent one and from none', () => {
    expect(parseReader('v1,1791299990\r\n')).toBe(1_791_299_990)
    expect(parseReader('')).toBeNull()
    expect(readerState(`v1,${String(NOW - 29)}\r\n`, NOW)).toBe('answering')
    expect(readerState(`v1,${String(NOW - 30)}\r\n`, NOW)).toBe('silent')
    // Caught mid-rewrite, the file is empty for an instant: silent, which waits — never "no recorder".
    expect(readerState('', NOW)).toBe('silent')
    expect(readerState(null, NOW)).toBe('never')
  })
})

describe('the plan', () => {
  const pending = (id: string, alert: PushAlert = r3, firedAgo = 5): OpenPush =>
    ({ alert_id: id, state: 'pending', line_id: null, fired_unix: NOW - firedAgo, updated_unix: NOW - firedAgo, alert })
  const queued = (id: string, line: string, queuedAgo: number): OpenPush =>
    ({ alert_id: id, state: 'queued', line_id: line, fired_unix: NOW - queuedAgo, updated_unix: NOW - queuedAgo, alert: r3 })
  const plan = (open: OpenPush[], overrides: Partial<Parameters<typeof planPushes>[0]> = {}) =>
    planPushes({ open, reader: 'answering', queue: [], nowUnix: NOW, login: LOGIN, currency: 'USD', lineId: 'line-new', ...overrides })
  const writtenAgo = (seconds: number): QueueLine => ({ line_id: `old-${String(seconds)}`, login: 96_938, level: 2, not_after_unix: NOW - seconds + LINE_TTL_SECONDS, text: 'x' })

  it('writes everything that waits as one line, good for ten minutes', () => {
    expect(plan([pending('a'), pending('b', r1)])).toEqual({
      expiredLines: [], unsent: [],
      write: {
        alert_ids: ['a', 'b'],
        line: { line_id: 'line-new', login: LOGIN, level: 3, not_after_unix: NOW + 600, text: 'Hamrah L3: R1 daily loss at 100% of your limit - 10201.50 USD of 10200.00 USD | R3 XAUUSD has no stop for 2 min' },
      },
    })
    expect(plan([])).toEqual({ expiredLines: [], unsent: [], write: null })
  })

  /** V6: ten a minute is MetaTrader's limit, eight is ours — counted over every login, since the terminal counts none. */
  it('writes no ninth line inside a minute, and loses nothing by waiting: the alert stays pending', () => {
    const full = Array.from({ length: LINES_PER_MINUTE }, (_unused, index) => writtenAgo(index * 7))
    expect(plan([pending('a', r1)], { queue: full })).toEqual({ expiredLines: [], unsent: [], write: null })
    const oneAgedOut = [...full.slice(0, -1), writtenAgo(60)]
    expect(plan([pending('a', r1)], { queue: oneAgedOut }).write?.alert_ids).toEqual(['a'])
  })

  it('never exceeds eight lines a minute however the alerts arrive — one a tick for five minutes', () => {
    let queue: QueueLine[] = []
    let waiting: OpenPush[] = []
    const delivered: string[] = []
    for (let tick = 0; tick < 60; tick += 1) {
      const nowUnix = NOW + tick * 5
      waiting = [...waiting, { ...pending(`alert-${String(tick)}`, tick % 7 === 0 ? r1 : r3), fired_unix: nowUnix, updated_unix: nowUnix }]
      const { write, unsent } = planPushes({ open: waiting, reader: 'answering', queue, nowUnix, login: LOGIN, currency: 'USD', lineId: `line-${String(tick)}` })
      expect(unsent).toEqual([])
      if (write === null) continue
      queue = [...queue, write.line]
      delivered.push(...write.alert_ids)
      waiting = []
      const inTheLastMinute = queue.filter((line) => line.not_after_unix - LINE_TTL_SECONDS > nowUnix - 60).length
      expect(inTheLastMinute).toBeLessThanOrEqual(LINES_PER_MINUTE)
    }
    // Every alert fired went out on some line, except those of the last ticks still waiting for the minute to turn.
    expect(delivered).toEqual(Array.from({ length: delivered.length }, (_unused, index) => `alert-${String(index)}`))
    expect(delivered.length + waiting.length).toBe(60)
    expect(queue.length).toBeLessThan(60)
  })

  it('queues nothing with no recorder: unsent at once where none ever ran, and after ten minutes where one fell silent', () => {
    expect(plan([pending('a', r1)], { reader: 'never' })).toEqual({ expiredLines: [], unsent: [{ alert_id: 'a', error_code: PUSH_UNSENT.noReader }], write: null })
    expect(plan([pending('a', r1)], { reader: 'silent' })).toEqual({ expiredLines: [], unsent: [], write: null })
    expect(plan([pending('a', r1, 601)], { reader: 'silent' }).unsent).toEqual([{ alert_id: 'a', error_code: PUSH_UNSENT.readerSilent }])
  })

  /** A journal that was down for an hour must not push the alert it had not queued yet. */
  it('does not queue an alert that has waited past its ten minutes: it is unsent, and the fresh one beside it goes', () => {
    const { unsent, write } = plan([pending('stale', r1, 601), pending('fresh')])
    expect(unsent).toEqual([{ alert_id: 'stale', error_code: PUSH_UNSENT.expired }])
    expect(write?.alert_ids).toEqual(['fresh'])
    expect(plan([pending('edge', r1, 600)]).write?.alert_ids).toEqual(['edge'])
  })

  it('gives up a queued line only after its ten minutes and the grace, once however many alerts ride on it', () => {
    const stillIn = LINE_TTL_SECONDS + ACK_GRACE_SECONDS
    expect(plan([queued('a', 'line-1', stillIn), queued('b', 'line-1', stillIn)]).expiredLines).toEqual([])
    expect(plan([queued('a', 'line-1', stillIn + 1), queued('b', 'line-1', stillIn + 1), queued('c', 'line-2', 30)]).expiredLines).toEqual(['line-1'])
  })
})
