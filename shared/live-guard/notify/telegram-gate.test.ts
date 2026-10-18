import { describe, expect, it } from 'vitest'

import { telegramGate, type GateAlert } from './telegram-gate.ts'

/**
 * **The Telegram gate** (FIELD-1C, D-586): his mutes first, level 3 past the dedupe, and the window measured between
 * the two alerts' own times — at exactly N minutes the alert goes.
 */
const NOON = 1_760_778_000
const alert = (over: Partial<GateAlert> = {}): GateAlert => ({ rule: 'R13a', level: 2, occurredUnix: NOON, figure: 'R13a Profit lock: your stops do not keep 1,000.00 yet.', ...over })
const prefs = { muted_rules: [] as ('R13a' | 'R1')[], repeat_minutes: 30 }
const sentAt = (secondsBefore: number, figure = alert().figure) => ({ occurredUnix: NOON - secondsBefore, figure })

describe('telegramGate', () => {
  it('sends the first of its key', () => {
    expect(telegramGate(alert(), prefs, false, null)).toBe('send')
  })

  it('skips a rule he muted in Settings — at any level, before anything else', () => {
    expect(telegramGate(alert(), { ...prefs, muted_rules: ['R13a'] }, false, null)).toBe('muted')
    expect(telegramGate(alert({ level: 3 }), { ...prefs, muted_rules: ['R13a'] }, true, null)).toBe('muted')
    expect(telegramGate(alert({ rule: 'R1' }), { ...prefs, muted_rules: ['R13a'] }, false, null)).toBe('send')
  })

  it('skips a line he muted for today — at level 3 too', () => {
    expect(telegramGate(alert(), prefs, true, null)).toBe('muted-today')
    expect(telegramGate(alert({ level: 3 }), prefs, true, null)).toBe('muted-today')
  })

  it('skips the same figure inside the window, and sends it at exactly N minutes and after', () => {
    expect(telegramGate(alert(), prefs, false, sentAt(60))).toBe('repeat')
    expect(telegramGate(alert(), prefs, false, sentAt(30 * 60 - 1))).toBe('repeat')
    expect(telegramGate(alert(), prefs, false, sentAt(30 * 60))).toBe('send')
    expect(telegramGate(alert(), prefs, false, sentAt(31 * 60))).toBe('send')
  })

  it('sends inside the window when the figure in the message changed', () => {
    expect(telegramGate(alert(), prefs, false, sentAt(60, 'R13a Profit lock: your stops do not keep 900.00 yet.'))).toBe('send')
  })

  it('never holds back a level 3 as a repeat — with N = 0 as well', () => {
    expect(telegramGate(alert({ level: 3 }), prefs, false, sentAt(1))).toBe('send')
    expect(telegramGate(alert({ level: 3 }), { ...prefs, repeat_minutes: 0 }, false, sentAt(1))).toBe('send')
  })

  it('sends every one with N = 0', () => {
    expect(telegramGate(alert(), { ...prefs, repeat_minutes: 0 }, false, sentAt(0))).toBe('send')
  })
})
