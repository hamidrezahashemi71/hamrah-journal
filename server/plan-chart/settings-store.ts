import fs from 'node:fs'
import path from 'node:path'

import { DEFAULT_PLAN_CHART_SETTINGS, PlanChartSettingsSchema, type PlanChartSettings } from '../../shared/schemas/plan-chart-settings.ts'

/**
 * **A new plan on the chart, or not — in `<data root>/plan-chart.json`** (UX-11 item 28, D-1051): the tips' file's way
 * (`server/tips/settings-store.ts`, D-564) — a preference of this journal's machine, not journal data, so no column, no
 * migration and **in no backup**; a restore leaves it as it is. Written whole beside, then renamed. A file missing,
 * unreadable or out of shape reads as the default (on), and is never repaired behind his back: the next save writes it.
 *
 * **One store per process** (`composeJournal` makes it and hands the same one to every path that creates a plan): it
 * remembers what it read, so a second store on the same file would answer from its own memory after a save.
 */
export interface PlanChartStore {
  read(): PlanChartSettings
  write(settings: PlanChartSettings): void
}

export const PLAN_CHART_FILE = 'plan-chart.json'

export function createPlanChartStore(dataRoot: string): PlanChartStore {
  const file = path.join(dataRoot, PLAN_CHART_FILE)
  let known: PlanChartSettings | null = null
  return {
    read() {
      if (known !== null) return known
      try {
        const parsed = PlanChartSettingsSchema.safeParse(JSON.parse(fs.readFileSync(file, 'utf8')))
        known = parsed.success ? parsed.data : DEFAULT_PLAN_CHART_SETTINGS
      } catch {
        known = DEFAULT_PLAN_CHART_SETTINGS
      }
      return known
    },
    write(settings) {
      const checked = PlanChartSettingsSchema.parse(settings)
      fs.mkdirSync(dataRoot, { recursive: true })
      const temporary = `${file}.${String(process.pid)}.tmp`
      fs.writeFileSync(temporary, `${JSON.stringify(checked)}\n`, 'utf8')
      fs.renameSync(temporary, file)
      known = checked
    },
  }
}

/** What a path that creates a plan asks at that moment: is a new plan on the chart? */
export type NewPlanOnChart = () => boolean

/** The shipped answer, for a caller composed without the store (tests composed before item 28): on. */
export const SHIPPED_NEW_PLAN_ON_CHART: NewPlanOnChart = () => DEFAULT_PLAN_CHART_SETTINGS.new_plan_on_chart
