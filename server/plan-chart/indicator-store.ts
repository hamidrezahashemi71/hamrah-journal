import fs from 'node:fs'
import path from 'node:path'

import { INDICATOR_KEY, INDICATOR_OVERRIDES_MAX, INDICATOR_VALUE, IndicatorOverridesSchema, type IndicatorOverrides } from '../../shared/schemas/chart-indicator.ts'

/**
 * **What «اندیکاتور» overrides of «Hamrah Prep»'s display inputs — in `<data root>/chart-indicator.json`** (CHART-1, the plan's
 * §2.2; D-1129): the plan-chart switch's way (`settings-store.ts`, D-1051; the tips' file, D-564) — a preference of this
 * journal's machine, not journal data, so no column, no migration and **in no backup**; a restore leaves it as it is. One
 * set for the journal; the pass writes it into every bound login's `settings_<login>.csv`.
 *
 * - **Its own file, never a wider `plan-chart.json`** (data-integrity-reviewer's note 17 on the plan): an older build going
 *   back would read a widened strict file as out of shape and silently turn «پلن تازه روی چارت» back on.
 * - **Read key by key**: one key or value out of shape is left out and the rest kept — never the whole set dropped. A file
 *   missing or unreadable reads as no override (every value the indicator's input), and is never repaired behind his
 *   back: the next save writes it.
 * - **Written whole**: checked by the one schema, beside, then renamed.
 * - **One store per process** (`mountPlanLines` makes it): it remembers what it read.
 */
export interface IndicatorStore {
  read(): IndicatorOverrides
  write(overrides: IndicatorOverrides): void
}

export const CHART_INDICATOR_FILE = 'chart-indicator.json'

/** What a file holds, key by key: each pair of the right shape, up to the bound, in the file's order. */
function overridesOf(parsed: unknown): IndicatorOverrides {
  const held: unknown = typeof parsed === 'object' && parsed !== null ? (parsed as { overrides?: unknown }).overrides : undefined
  if (typeof held !== 'object' || held === null || Array.isArray(held)) return {}
  const kept: Record<string, string> = {}
  for (const [key, value] of Object.entries(held)) {
    if (Object.keys(kept).length >= INDICATOR_OVERRIDES_MAX) break
    if (INDICATOR_KEY.test(key) && typeof value === 'string' && INDICATOR_VALUE.test(value)) kept[key] = value
  }
  return kept
}

export function createIndicatorStore(dataRoot: string): IndicatorStore {
  const file = path.join(dataRoot, CHART_INDICATOR_FILE)
  let known: IndicatorOverrides | null = null
  return {
    read() {
      if (known !== null) return known
      try {
        known = overridesOf(JSON.parse(fs.readFileSync(file, 'utf8')))
      } catch {
        known = {}
      }
      return known
    },
    write(overrides) {
      const checked = IndicatorOverridesSchema.parse(overrides)
      fs.mkdirSync(dataRoot, { recursive: true })
      const temporary = `${file}.${String(process.pid)}.tmp`
      fs.writeFileSync(temporary, `${JSON.stringify({ overrides: checked })}\n`, 'utf8')
      fs.renameSync(temporary, file)
      known = checked
    },
  }
}
