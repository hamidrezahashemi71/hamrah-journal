import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CHART_INDICATOR_FILE, createIndicatorStore } from './indicator-store.ts'
import { createPlanChartStore, PLAN_CHART_FILE } from './settings-store.ts'

/**
 * **His overrides of the indicator's display inputs, in `chart-indicator.json`** (CHART-1, the plan's §2.2; D-1129) — a real
 * file in a temp data root. Its own file, never a wider `plan-chart.json` (an older build going back would read a widened
 * strict file as out of shape and turn «پلن تازه روی چارت» back on — data-integrity-reviewer's note 17 on the plan); read
 * key by key, so one bad pair never drops the rest. Red-proofs, against this file alone: the read made strict (one bad
 * pair → none) — "one key out of shape" red; the write sent to `plan-chart.json` — "never touches" red.
 */
let root: string

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-indicator-store-'))
})
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

const onDisk = (name: string): unknown => JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'))

describe('the indicator store', () => {
  it('reads no override with no file — every value the indicator’s input — and repairs nothing behind his back', () => {
    expect(createIndicatorStore(root).read()).toEqual({})
    expect(fs.existsSync(path.join(root, CHART_INDICATOR_FILE))).toBe(false)
  })

  it('keeps what he set, across a restart of the journal', () => {
    createIndicatorStore(root).write({ day_hl: '1', alert_atr5_h: '150', color_level_r: '#ff69b4' })
    expect(createIndicatorStore(root).read()).toEqual({ day_hl: '1', alert_atr5_h: '150', color_level_r: '#ff69b4' })
    expect(onDisk(CHART_INDICATOR_FILE)).toEqual({ overrides: { day_hl: '1', alert_atr5_h: '150', color_level_r: '#ff69b4' } })
  })

  it('never touches plan-chart.json — his «پلن تازه روی چارت» stays as it was, strict file and all', () => {
    createPlanChartStore(root).write({ new_plan_on_chart: false })
    const before = fs.readFileSync(path.join(root, PLAN_CHART_FILE))
    createIndicatorStore(root).write({ day_hl: '1' })
    expect(fs.readFileSync(path.join(root, PLAN_CHART_FILE))).toEqual(before)
    expect(createPlanChartStore(root).read()).toEqual({ new_plan_on_chart: false })
  })

  it('reads key by key: one key or value out of shape is left out, the rest kept', () => {
    fs.writeFileSync(path.join(root, CHART_INDICATOR_FILE), JSON.stringify({ overrides: { day_hl: '1', 'Bad Key': '1', levels: 'two words', corner: 0, level_text: 'price' } }))
    expect(createIndicatorStore(root).read()).toEqual({ day_hl: '1', level_text: 'price' })
  })

  it('reads a damaged file as no override — never throws', () => {
    fs.writeFileSync(path.join(root, CHART_INDICATOR_FILE), '{ "overrides": ')
    expect(createIndicatorStore(root).read()).toEqual({})
    fs.writeFileSync(path.join(root, CHART_INDICATOR_FILE), JSON.stringify({ overrides: ['day_hl'] }))
    expect(createIndicatorStore(root).read()).toEqual({})
  })

  it('refuses to write a set out of shape, and the file stays as it was', () => {
    const store = createIndicatorStore(root)
    store.write({ day_hl: '1' })
    expect(() => { store.write({ day_hl: '1', 'Day HL': '0' }) }).toThrow()
    expect(onDisk(CHART_INDICATOR_FILE)).toEqual({ overrides: { day_hl: '1' } })
    expect(store.read()).toEqual({ day_hl: '1' })
  })
})
