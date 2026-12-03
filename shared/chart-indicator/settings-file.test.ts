import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { emptiedSettingsText, settingsFileName, settingsText } from './settings-file.ts'

/**
 * **The settings file, byte for byte** (CHART-1, D-1128; the plan's §2.2–2.3) — against `indicator/tests/fixtures/`, written
 * by hand and read by indicator 1.03's self-test from the other side (session 2). The keys here are the fixture's only:
 * the journal names none — the indicator declares its own (C14).
 */
const fixture = (name: string): Buffer => fs.readFileSync(fileURLToPath(new URL(`../../indicator/tests/fixtures/${name}`, import.meta.url)))
const bytes = (text: string): Buffer => Buffer.from(new TextEncoder().encode(text))

describe('the settings file', () => {
  it('is his overrides, sorted by key, ASCII and CRLF, #end,4 — whatever order they were set in', () => {
    const { text, skipped } = settingsText({ login: 96_440, values: { level_text: 'price', day_hl: '1', color_level_r: '#ff69b4', alert_atr5_h: '150' } })
    expect(skipped).toEqual([])
    expect(bytes(text).equals(fixture('settings_96440.csv'))).toBe(true)
  })

  it('is still a file with no override — "nothing set" is not "not written"', () => {
    expect(bytes(settingsText({ login: 96_440, values: {} }).text).equals(fixture('settings_96440_empty.csv'))).toBe(true)
  })

  it('leaves out a pair it cannot carry and says which key — a comma, a space, a word too long, a key of another shape', () => {
    const { text, skipped } = settingsText({ login: 96_440, values: { day_hl: '1', 'Bad-Key': '1', level_text: 'a,b', note: 'two words', long: 'x'.repeat(33) } })
    expect(skipped).toEqual(['Bad-Key', 'level_text', 'long', 'note'])
    expect(text).toBe('#hamrah-indicator v1,96440\r\nkey,value\r\nday_hl,1\r\n#end,1\r\n')
  })

  it('is settings_<login>.csv, throws on no login, and empties to its own envelope only', () => {
    expect(settingsFileName(96_440)).toBe('settings_96440.csv')
    expect(() => settingsText({ login: -1, values: {} })).toThrow(/cannot be written/)
    expect(emptiedSettingsText(fixture('settings_96440.csv').toString('utf8'))).toBe(fixture('settings_96440_empty.csv').toString('utf8'))
    expect(emptiedSettingsText(fixture('levels_96440_XAUUSD.csv').toString('utf8'))).toBeNull()
  })
})
