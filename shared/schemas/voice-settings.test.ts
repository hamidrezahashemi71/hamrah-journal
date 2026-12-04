import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { GuardSettingsRowSchema, GuardSettingsSchema } from './guard-settings.ts'
import { VOICE_COLUMNS, VOICE_DEFAULTS, VoiceSwitchSchema } from './voice-settings.ts'

/**
 * **The voices' schema** (DESK-NOTIFY-1, 0084, D-1097; ORDER-END-1 part 2, 0090, D-1138): `VOICE_DEFAULTS` is what each voice's
 * own migration writes as its column's DEFAULT (one default, two places — the stepped migration tests read the table's too); a
 * press names only a voice; the forms' set never holds one, the stored row always does.
 */
const MIGRATIONS = ['0084_desk_notify1.sql', '0090_order_end.sql']
  .map((name) => readFileSync(fileURLToPath(new URL(`../../server/db/migrations/${name}`, import.meta.url)), 'utf8'))

describe('the voices', () => {
  it('default as their migrations write them — the signals’ notice off, the fill’s sound on, the order’s end on (0090)', () => {
    const written = Object.fromEntries(VOICE_COLUMNS.map((column) => {
      const pattern = new RegExp(`ADD COLUMN ${column} INTEGER NOT NULL DEFAULT (\\d)\\b`)
      const found = MIGRATIONS.map((text) => pattern.exec(text)).filter((match) => match !== null)
      return [column, found.length === 1 ? Number(found[0]?.[1]) : null]
    }))
    expect(written).toEqual(VOICE_DEFAULTS)
    expect(VOICE_DEFAULTS).toEqual({ signal_notice: 0, fill_sound: 1, order_end_sound: 1 })
  })

  it('takes a press of one voice only, never a column name it does not know', () => {
    expect(VoiceSwitchSchema.safeParse({ voice: 'fill_sound', on: false }).success).toBe(true)
    for (const voice of ['auto_record', 'executor_enabled', 'fill_sound; DROP TABLE cards', '']) expect(VoiceSwitchSchema.safeParse({ voice, on: true }).success, voice).toBe(false)
  })

  it('stays out of the forms’ set, and rides in the stored row — a row from before 0084 reads the defaults', () => {
    for (const column of VOICE_COLUMNS) expect(Object.keys(GuardSettingsSchema.shape)).not.toContain(column)
    expect(Object.keys(GuardSettingsRowSchema.shape)).toEqual(expect.arrayContaining([...VOICE_COLUMNS]))
  })
})
