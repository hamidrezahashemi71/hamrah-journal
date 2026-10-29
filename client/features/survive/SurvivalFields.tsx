import type { ReactNode } from 'react'

import { bpText } from '../../../shared/live-guard/prop.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Field, InfoHint, Select, type FieldHelp } from '../../design/index.ts'
import { readPercent } from '../live-guard/settings/guardSettingsText.ts'
import type { PropBox, PropRulesTexts } from '../prop-rules/settings/propRulesText.ts'
import { useSettingsLists } from '../settings/lists.ts'
import settings from '../settings/Settings.module.css'
import { SURVIVE_WORDS } from './locale/index.ts'
import { survivalOf } from './surviveText.ts'

/**
 * **«قوانین پراپ»'s SURVIVE-1 rows** (D-777, D-781): R32's two boxes — with the survival risk they give, live from what
 * is typed, «ریسک بقا 0.73 %» — the second chance, and the setups this account trades. A part of `PropRulesBlock`, kept
 * apart so that form stays one screen: the texts and the save are the form's, this only draws the rows.
 */
export function SurvivalFields({ texts, set, box }: {
  texts: PropRulesTexts
  set: (next: Partial<PropRulesTexts>) => void
  /** The form's own box: its stepper, its refusal, its `data-guard-setting`. */
  box: (name: PropBox, label: string, help: FieldHelp) => ReactNode
}) {
  const words = useWords(SURVIVE_WORDS)
  const said = words.settings
  const { setups } = useSettingsLists()
  const live = survivalOf({
    prop_total_dd_max_bp: readPercent(texts.totalDd) ?? null,
    strategy_max_dd_r_hundredths: readPercent(texts.worstDd) ?? null,
    survival_safety_hundredths: readPercent(texts.safety) ?? 0,
  })
  // Each named setup once, by name: a version is the same strategy (D-781). A retired one stays while the list holds it.
  const listed = texts.allowedSetups ?? []
  const names = [...new Set([...setups.flatMap((setup) => (setup.name === null || (setup.retired_at !== null && !listed.includes(setup.name)) ? [] : [setup.name])), ...listed])]
  const tick = (name: string, on: boolean): void => {
    const next = on ? [...listed, name] : listed.filter((one) => one !== name)
    set({ allowedSetups: next.length === 0 ? null : names.filter((one) => next.includes(one)) })
  }

  return (
    <>
      {box('worstDd', said.worstDd, live === null ? { hint: said.worstDdHint } : { note: words.survival.live(bpText(live)) })}
      {box('safety', said.safety, { hint: said.safetyHint })}
      <Field label={said.chanceAgain}>
        {({ id, describedBy }) => (
          <Select id={id} aria-describedby={describedBy} value={String(texts.chanceAgain)} data-guard-setting="chanceAgain"
            onChange={(event) => { set({ chanceAgain: event.target.value === '1' ? 1 : 0 }) }}>
            <option value="0">{said.chanceAgainOptions[0]}</option>
            <option value="1">{said.chanceAgainOptions[1]}</option>
          </Select>
        )}
      </Field>
      <fieldset className={settings.checklist} data-guard-setting="allowedSetups">
        <legend className={`${settings.meta} ${settings.legendHint}`}>{said.setups}<InfoHint text={said.setupsHint} /></legend>
        {names.map((name) => (
          <label key={name} className={settings.tick}>
            <input type="checkbox" checked={listed.includes(name)} data-allowed-setup={name} onChange={(event) => { tick(name, event.target.checked) }} />
            <span dir="auto">{name}</span>
          </label>
        ))}
      </fieldset>
    </>
  )
}
