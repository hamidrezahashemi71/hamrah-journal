import type { SurvivalCap } from '../../../shared/live-guard/sizing-status.ts'
import { tomorrowAnswer, type SurviveFacts, type Tomorrow } from '../../../shared/survive/tomorrow.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { GateLine, type GateMark } from '../sizing/GateLine.tsx'
import sizing from '../sizing/SizingPanel.module.css'
import { SURVIVE_WORDS } from './locale/index.ts'
import { survivalLabel, tomorrowLine } from './surviveText.ts'

const MARK: Readonly<Record<Tomorrow['state'], GateMark>> = { yes: 'pass', at_risk: 'warn', unknown: 'warn', no: 'shut' }

/**
 * **SURVIVE-1 in the sizing panel** — the rows under the answer, every one a warning (C7): the size is given whatever
 * they say.
 *
 * - **«فردا معامله می‌کنم؟» for the entry being sized** (§1): the guard's worst case with this leg's risk added, once it
 *   is sized — the same answer the strip gives, with the new leg in it. «نقض = پایان حساب…» after it on a prop with no
 *   second chance whose total already stands at level 2.
 * - **R32's row** (§2): «ریسک بقا 0.73 % (بدترین افت 11R × 1.5 در 12 %)» — what the fourth cap is worked from.
 * - **The setup lock** (§3): the setup picked is off the account's list.
 */
export function SurviveLines({ survive, survival, extraRiskMinor, setupOutside }: {
  survive: SurviveFacts | null
  survival: SurvivalCap | null
  /** The sized leg's risk, its exit cost in; null until it is sized — then the line is the strip's own. */
  extraRiskMinor: number | null
  setupOutside: boolean
}) {
  const words = useWords(SURVIVE_WORDS)
  // Until the leg is sized there is no leg to add: the answer is the strip's own.
  const answer = survive === null ? null : extraRiskMinor === null ? tomorrowAnswer(survive) : tomorrowAnswer(survive, extraRiskMinor)
  const label = survival === null ? null : survivalLabel({ prop_total_dd_max_bp: survival.total_bp, strategy_max_dd_r_hundredths: survival.dd_r_hundredths, survival_safety_hundredths: survival.safety_hundredths }, words)
  return (
    <>
      {answer !== null && survive !== null && (
        <GateLine mark={MARK[answer.state]} gate={{ attribute: 'data-sizing-gate', value: 'TOMORROW' }}>
          {words.mark(MARK[answer.state])}{tomorrowLine(answer, survive.last_chance, words).map((part, index) => <span key={index}>{part}</span>)}
        </GateLine>
      )}
      {label !== null && <p className={sizing.note} data-sizing-gate="SURVIVAL">{label}</p>}
      {setupOutside && <GateLine mark="warn" gate={{ attribute: 'data-sizing-gate', value: 'SETUP_LOCK' }}>{words.mark('warn')}{words.setupOutside}</GateLine>}
    </>
  )
}
