import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterAll, describe, expect, it } from 'vitest'

import { brokerUnix, exportText, type BarRow } from '../../test-support/bar-day.ts'
import { createDayLister } from './days.ts'

/**
 * **The days a bar file holds, as the replay itself reads them** (SIM-3 item 3, D-754): the real `run.py --list-days`,
 * so the calendar can only offer a day the replay will play. A broker day is the bar's own wall clock (SIM-K1) — a bar
 * at 23:59 is that day, the next at 00:00 the next.
 */
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-days-'))
afterAll(() => { fs.rmSync(folder, { recursive: true, force: true }) })

const bar = (iso: string): BarRow => ({ time: brokerUnix(iso), open: 400_000, high: 400_050, low: 399_950, close: 400_010 })

function barFile(name: string, rows: readonly BarRow[]): string {
  const file = path.join(folder, name)
  fs.writeFileSync(file, exportText(rows), 'ascii')
  return file
}

describe('the bar file’s days', () => {
  const listDays = createDayLister(process.env)

  it('are the broker days it holds a bar on, in order, once each', async () => {
    const file = barFile('two-days.csv', [bar('2025-03-12T01:05:00'), bar('2025-03-12T23:59:00'), bar('2025-03-13T00:00:00'), bar('2025-03-17T09:00:00')])
    expect(await listDays(file, 2)).toEqual({ days: ['2025-03-12', '2025-03-13', '2025-03-17'], error: null })
  }, 60_000)

  it('are read once per file and kept until the file changes', async () => {
    const file = barFile('kept.csv', [bar('2025-03-12T01:05:00')])
    const first = listDays(file, 2)
    expect(listDays(file, 2)).toBe(first)
    await first
    fs.writeFileSync(file, exportText([bar('2025-03-12T01:05:00'), bar('2025-03-14T01:05:00')]), 'ascii')
    fs.utimesSync(file, new Date(), new Date(Date.now() + 5_000))
    expect((await listDays(file, 2)).days).toEqual(['2025-03-12', '2025-03-14'])
  }, 60_000)

  it('say why when the replay refuses the file, by its line — and when there is none', async () => {
    const file = path.join(folder, 'broken.csv')
    fs.writeFileSync(file, `${exportText([bar('2025-03-12T01:05:00')])}2025.03.12\t01:06:00\tx\t1\t1\t1\t10\t0\r\n`, 'ascii')
    const broken = await listDays(file, 2)
    expect(broken.days).toBeNull()
    expect(broken.error).toContain('line 3')
    expect(await listDays(path.join(folder, 'missing.csv'), 2)).toMatchObject({ days: null })
  }, 60_000)
})
