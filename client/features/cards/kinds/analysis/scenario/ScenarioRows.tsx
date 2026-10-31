import type { Scenario } from '../../../../../../shared/ai/scenario.ts'
import { useWords } from '../../../../../app/locale/useWords.ts'
import { RISK_WORDS } from '../../../risk/locale/index.ts'
import { SCENARIO_WORDS } from './locale/index.ts'
import styles from './ScenarioRows.module.css'

/**
 * **A scenario, drawn as rows — never as its JSON** (UX-7 item 8, D-844): the side, the symbol and the three prices on
 * one line, then the trigger, the invalidation and the grade when there is one. One component for his own scenario on
 * the #analysis card and Claude's in «گفت‌وگو», so the two read alike. Prices are as written — Latin, isolated LTR.
 */
export function ScenarioRows({ scenario }: { scenario: Scenario }) {
  const words = useWords(SCENARIO_WORDS)
  const risk = useWords(RISK_WORDS)
  const figure = (label: string, price: string) => (
    <>
      {' · '}{label} <bdi className="tabular" dir="ltr">{price}</bdi>
    </>
  )
  return (
    <ul className={styles.rows} data-scenario-rows>
      <li className={styles.figures}>
        {scenario.direction === 'LONG' ? risk.fields.long : risk.fields.short} <bdi dir="ltr">{scenario.symbol}</bdi>
        {figure(words.entry, scenario.entry)}
        {figure(risk.position.stop, scenario.stop)}
        {figure(risk.position.target, scenario.target)}
      </li>
      <li dir="auto">{words.rows.trigger(scenario.trigger)}</li>
      <li dir="auto">{words.rows.invalidation(scenario.invalidation)}</li>
      {scenario.grade !== undefined && <li>{words.rows.grade(scenario.grade)}</li>}
    </ul>
  )
}
