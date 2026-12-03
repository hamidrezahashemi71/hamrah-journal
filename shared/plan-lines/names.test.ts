import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { prepFileNameOf } from '../prep/csv.ts'
import { emptiedJournalFile, isJournalFileName } from './names.ts'

/**
 * **The journal's own files in the prep folder, by name — exactly three kinds** (CHART-1, D-1128; the reviewer's minor 13
 * on the plan). The journal writes and empties these and nothing else; the prep watcher passes these by and takes the
 * indicator's own, which start with a digit (its 09:30 files) or are `.txt` (1.03's status, session 2).
 */
const fixture = (name: string): Uint8Array => fs.readFileSync(fileURLToPath(new URL(`../../indicator/tests/fixtures/${name}`, import.meta.url)))
const decoded = (bytes: Uint8Array | null): string | null => (bytes === null ? null : new TextDecoder().decode(bytes))

describe('the journal’s file names', () => {
  it('are plans_ and levels_ of a login and a symbol, and settings_ of a login — nothing else', () => {
    for (const name of ['plans_96440_XAUUSD.csv', 'levels_53238766_US30.csv', 'levels_96440_XAU_USD.csv', 'settings_96440.csv']) expect(isJournalFileName(name), name).toBe(true)
    for (const name of [
      'plans_XAUUSD.csv', 'plans_096440_XAUUSD.csv', 'levels_96440_.csv', 'settings_96440_XAUUSD.csv', 'settings_.csv', 'plans_96440_XAUUSD.csv.tmp',
      'status_96440_XAUUSD_M5.txt', '96440_XAUUSD_20261125.csv', 'plans_96440_..\\x.csv', 'plans_96440_a/b.csv', 'other_96440.csv',
    ]) expect(isJournalFileName(name), name).toBe(false)
  })

  it('never meet the indicator’s own prep files — every name the prep parser takes is not the journal’s', () => {
    const indicators = ['96440_XAUUSD_20261125.csv', '53238766_US30_20261125.csv']
    for (const name of indicators) {
      expect(prepFileNameOf(name), name).not.toBeNull()
      expect(isJournalFileName(name), name).toBe(false)
    }
  })
})

describe('a file of the journal no account asks for, emptied', () => {
  it('by its own kind’s envelope — the levels and the settings files', () => {
    expect(decoded(emptiedJournalFile('levels_96440_XAUUSD.csv', fixture('levels_96440_XAUUSD.csv')))).toBe(decoded(fixture('levels_96440_XAUUSD_empty.csv')))
    expect(decoded(emptiedJournalFile('settings_96440.csv', fixture('settings_96440.csv')))).toBe(decoded(fixture('settings_96440_empty.csv')))
  })

  it('never by another kind’s — bytes that are not their name’s kind are left alone', () => {
    expect(emptiedJournalFile('settings_96440.csv', fixture('levels_96440_XAUUSD.csv'))).toBeNull()
    expect(emptiedJournalFile('plans_96440_XAUUSD.csv', fixture('settings_96440.csv'))).toBeNull()
    expect(emptiedJournalFile('levels_96440_XAUUSD.csv', fixture('plans_96440_XAUUSD_ci.csv'))).toBeNull()
  })
})
