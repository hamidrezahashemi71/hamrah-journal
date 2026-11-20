import { useState } from 'react'

import type { PlanChartSettings } from '../../../shared/schemas/plan-chart-settings.ts'
import { useErrorText, useWords } from '../../app/locale/useWords.ts'
import { useResource } from '../../app/useResource.ts'
import { InfoHint } from '../../design/index.ts'
import { useDirty, useSettingsBlock } from '../settings/CategoryForm.tsx'
import settings from '../settings/Settings.module.css'
import { readPlanChartSettings, savePlanChartSettings } from './api.ts'
import { PLAN_CHART_WORDS } from './locale/index.ts'

/**
 * **Settings → «ژورنال» → «نمایش روی چارت»** (UX-11 item 28, D-1051; the heading §139 Q1): one switch, «پلن تازه روی چارت نشان داده شود», on as
 * shipped, through the category's one «ذخیره» (D-819). It acts at a plan's first save only — every maker alike (his
 * ruling 15:28) — and is this machine's file (`plan-chart.json`), in no backup, as the block says.
 */
export function NewPlanChartBlock() {
  const words = useWords(PLAN_CHART_WORDS).settings
  const stored = useResource((signal) => readPlanChartSettings(signal), [])
  if (stored.error !== null) return <p className={settings.error} role="alert">{words.loadError}</p>
  return stored.data === null ? null : <NewPlanChartForm stored={stored.data} />
}

function NewPlanChartForm({ stored }: { stored: PlanChartSettings }) {
  const words = useWords(PLAN_CHART_WORDS).settings
  const errorText = useErrorText()
  const [onChart, setOnChart] = useState(stored.new_plan_on_chart)
  const { dirty, markSaved } = useDirty({ onChart })

  useSettingsBlock('plan-chart', {
    dirty,
    valid: true,
    save: async () => {
      try {
        await savePlanChartSettings({ new_plan_on_chart: onChart })
        markSaved({ onChart })
        return { state: 'saved' }
      } catch (cause: unknown) {
        return { state: 'failed', reason: errorText(cause, words.saveError) }
      }
    },
  })

  return (
    <section className={`${settings.section} ${settings.form}`} aria-label={words.title} data-plan-chart-settings>
      <h3 className={settings.legend}>{words.title}</h3>
      <span className={settings.tickRow}>
        <label className={settings.tick}>
          <input type="checkbox" checked={onChart} data-plan-chart-setting="new_plan_on_chart" onChange={(event) => { setOnChart(event.target.checked) }} />
          <span>{words.switch}</span>
        </label>
        <InfoHint text={words.switchHint} />
      </span>
      <p className={settings.meta}>{words.machine}</p>
    </section>
  )
}
