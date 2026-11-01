import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { parseDecimalToScaled } from '../price.ts'
import type { Direction } from '../schemas/primitives.ts'
import { PRICE_SCALE, readOctoberBars } from '../sp2l/fixtures/read-fixtures.ts'
import { rowsAt } from './rules.ts'
import { breakoutOf } from './snapshot.ts'

/**
 * **His October bars, through BRK-1's definitions two ways** (scope-warden's redirect on the BRK-1 plan, D-873): the
 * journal's `rowsAt` + `breakoutOf`, and `fixtures/reference_breakout.py` — standard-library Python, exact fractions,
 * written apart from this code from the D-867/D-868 definitions. Eleven moments: every session, both sides, a plan's
 * entry and a swing as the level, no stop, no entry, the market shut, and a bar's close met to the second and missed by
 * one (R4's one-bar shift, on real bars). A difference is a defect in one of the two, never a tuning of the files.
 */

const at = (name: string): URL => new URL(`./fixtures/${name}`, import.meta.url)
const csv = (name: string): Record<string, string>[] => {
  const [head = '', ...rows] = readFileSync(at(name), 'utf8').split(/\r?\n/).filter((line) => line.length > 0)
  const columns = head.split(',')
  return rows.map((row) => Object.fromEntries(row.split(',').map((cell, index) => [columns[index] ?? '', cell])))
}
const sha256 = (name: string): string => createHash('sha256').update(readFileSync(at(name))).digest('hex')
const priceOr = (text: string | undefined): number | null => (text === undefined || text === '' ? null : parseDecimalToScaled(text, PRICE_SCALE, 'price'))
const brokerUnix = (text: string): number => Date.parse(`${text}Z`) / 1000
const cell = (value: number | string | null): string => (value === null ? '' : String(value))

describe('BRK-1 on the October file — the journal and the reference agree (D-873)', () => {
  const bars = readOctoberBars()
  const cases = csv('breakout_cases.csv')
  const reference = new Map(csv('breakout_reference.csv').map((row) => [row.case ?? '', row]))

  it('reads the oracle and its cases byte for byte', () => {
    expect(cases).toHaveLength(11)
    expect(sha256('reference_breakout.py')).toBe(SHA.script)
    expect(sha256('breakout_cases.csv')).toBe(SHA.cases)
    expect(sha256('breakout_reference.csv')).toBe(SHA.reference)
  })

  it.each(cases.map((row) => [row.case ?? '', row] as const))('%s', (name, row) => {
    const asOf = brokerUnix(row.as_of ?? '')
    const entry = priceOr(row.entry)
    const raw = bars.filter((bar) => bar.time <= asOf + Number(row.read_ahead_seconds))
    const figures = breakoutOf({
      card: { direction: row.direction as Direction, entry_scaled: entry, stop_scaled: priceOr(row.stop) },
      barrier: row.barrier === 'PLAN_ENTRY' ? { from: 'PLAN_ENTRY', entry } : { from: 'SWING' },
      rows: rowsAt(raw, asOf),
      asOf,
      newsMinutes: null,
    })
    const expected = reference.get(name)
    expect({
      source: cell(figures.brk_level_source), level: cell(figures.brk_level_scaled), touches: cell(figures.brk_touch_count),
      compression: cell(figures.brk_compression_bp), overlap: cell(figures.brk_overlap_bp), approach: cell(figures.brk_approach),
      body: cell(figures.brk_bar_body_bp), size: cell(figures.brk_bar_size_bp), room: cell(figures.brk_room_r_hundredths),
      session: cell(figures.brk_session), atr: cell(figures.brk_atr_scaled),
    }).toEqual({
      source: expected?.source, level: expected?.level, touches: expected?.touches, compression: expected?.compression,
      overlap: expected?.overlap, approach: expected?.approach, body: expected?.body, size: expected?.size, room: expected?.room,
      session: expected?.session, atr: expected?.atr,
    })
  })

  it('moves every bar figure when the moment is one second short of a bar\'s close (R4 on real bars)', () => {
    const [atClose, before] = [reference.get('trade-at-a-bar-close'), reference.get('trade-one-second-before-it')]
    for (const figure of ['compression', 'overlap', 'body', 'size', 'atr'] as const) expect(atClose?.[figure]).not.toBe(before?.[figure])
  })
})

const SHA = {
  script: 'f4175c2975930fff290d624c0c088b8ae301a0e8ae8516cbb55628c4028f6aae',
  cases: 'e83c2afe63cab48b0109ef9defad39a5ec8795aef654c9a04f77cca400613346',
  reference: 'aadcecc74f23764fb93db4f5c32da312530c1cece258a820228a32f796ec3a45',
} as const
