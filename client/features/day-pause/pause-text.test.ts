import { describe, expect, it } from 'vitest'

import type { DayPause } from '../../../shared/schemas/day-pause.ts'
import en from './locale/en.ts'
import fa from './locale/fa.ts'
import { choiceRows, earlyWords, localTime, minuteOfText, stateLine, stateTip, timeAt, untilAnswer, type TradingDay } from './pauseText.ts'

/**
 * **«مکث» in words** (PAUSE-1, D-1122): the state, the popover's choices with their ends and shut reasons, «تا ساعت …»'s box,
 * the early resume's question — both languages, on his clock: broker = UTC+2, the broker day ends at 22:00 UTC (01:30 Tehran).
 *
 * Red-proofs, each against this file alone: a choice AT the day's end left open (`>` for `>=` in the rule's use); the
 * minutes left rounded down; the box taking "24:00"; the state's time read on the page's own clock instead of the broker's.
 */
const BROKER = { zone: 'broker', offset_minutes: 120 } as const
const DAY: TradingDay = { edge: { day: '2026-12-02', clock: BROKER }, endMs: Date.parse('2026-12-02T22:00:00Z') }
const at = (brokerTime: string): number => Date.parse(`2026-12-02T${brokerTime}:00Z`) - 120 * 60_000
const pause = (over: Partial<DayPause> = {}): DayPause => ({
  id: '00000000-0000-4000-8000-000000000001', account_id: '00000000-0000-4000-8000-000000000002', broker_day: '2026-12-02',
  paused_at: '2026-12-02T12:00:00.000Z', span: 'TIMED', ends_at: '2026-12-02T12:30:00.000Z', ended_at: null, ended_by: null, ...over,
})

describe('the written state', () => {
  it('says a timed pause’s end on the broker clock, and an open one by its name', () => {
    expect(stateLine(pause(), BROKER, en)).toBe('Paused until 14:30 broker')
    expect(stateLine(pause(), BROKER, fa)).toBe('مکث تا 14:30 بروکر')
    expect(stateLine(pause({ span: 'UNTIL_RESUMED', ends_at: '2026-12-02T22:00:00.000Z' }), BROKER, fa)).toBe('مکث')
  })

  it('its tooltip says since, until and his own time', () => {
    const local = localTime(Date.parse('2026-12-02T12:30:00Z'))
    expect(stateTip(pause(), BROKER, en)).toBe(`Since 14:00 broker · until 14:30 broker (${local} your time)`)
    expect(stateTip(pause(), BROKER, fa)).toBe(`از 14:00 بروکر · تا 14:30 بروکر (${local} به وقت شما)`)
  })

  it('names no broker on his own clock', () => {
    const own = new Date(2026, 11, 2, 9, 5).getTime()
    expect(timeAt({ zone: 'local' }, own, fa)).toBe('09:05')
  })
})

describe('the popover’s choices', () => {
  it('offers the open one and each timed one with its end', () => {
    expect(choiceRows(at('14:00'), DAY, en).map((row) => [row.label, row.line, row.shut])).toEqual([
      ['Until I resume', 'at the latest, the trading day’s end', false],
      ['15 minutes — until 14:15 broker', null, false],
      ['30 minutes — until 14:30 broker', null, false],
      ['60 minutes — until 15:00 broker', null, false],
    ])
  })

  it('shuts a choice that would reach the day’s end, with its reason — never clamped', () => {
    const rows = choiceRows(at('23:30'), DAY, fa)
    expect(rows.map((row) => row.shut)).toEqual([false, false, true, true])
    expect(rows[2]?.line).toBe('بعد از پایان روز معاملاتی (00:00 بروکر)')
    expect(rows[1]?.label).toBe('15 دقیقه — تا 23:45 بروکر')
  })

  it('sends what the route takes', () => {
    expect(choiceRows(at('14:00'), DAY, en).map((row) => row.choice)).toEqual([
      { until: 'resumed' }, { until: 'minutes', minutes: 15 }, { until: 'minutes', minutes: 30 }, { until: 'minutes', minutes: 60 },
    ])
  })
})

describe('«تا ساعت …»', () => {
  it('reads HH:MM and H:MM, Latin digits, a real minute of the day', () => {
    expect(minuteOfText('14:45')).toBe(885)
    expect(minuteOfText(' 9:05 ')).toBe(545)
    expect(minuteOfText('23:59')).toBe(1439)
    expect(minuteOfText('24:00')).toBeNull()
    expect(minuteOfText('14:60')).toBeNull()
    expect(minuteOfText('1445')).toBeNull()
  })

  it('takes a later minute before the day’s end, with his own time beside it', () => {
    const local = localTime(Date.parse('2026-12-02T12:45:00Z'))
    expect(untilAnswer('14:45', at('14:00'), DAY, en)).toEqual({ choice: { until: 'broker_minute', minute: 885 }, local: `${local} your time` })
    expect(untilAnswer('23:59', at('14:00'), DAY, en)).toMatchObject({ choice: { minute: 1439 } })
  })

  it('refuses now, a minute before it, the broker’s midnight and what is no time, in one sentence', () => {
    const error = { error: 'ساعتی بعد از اکنون و پیش از 00:00 بروکر' }
    expect(untilAnswer('14:00', at('14:00'), DAY, fa)).toEqual(error)
    expect(untilAnswer('13:59', at('14:00'), DAY, fa)).toEqual(error)
    expect(untilAnswer('00:00', at('14:00'), DAY, fa)).toEqual(error)
    expect(untilAnswer('ab', at('14:00'), DAY, fa)).toEqual(error)
    expect(untilAnswer('  ', at('14:00'), DAY, fa)).toEqual({ empty: true })
  })
})

describe('the early resume', () => {
  it('names the end and the minutes left, rounded up', () => {
    expect(earlyWords(pause(), BROKER, at('14:18'), en)).toEqual({ title: 'Resume before 14:30 broker?', line: 'You paused until 14:30 broker — 12 minutes left.' })
    expect(earlyWords(pause(), BROKER, at('14:18') + 1_000, fa)).toEqual({ title: 'ادامه پیش از 14:30 بروکر؟', line: 'تا 14:30 بروکر مکث کرده‌اید — 12 دقیقه مانده.' })
  })
})
