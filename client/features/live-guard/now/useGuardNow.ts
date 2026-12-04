import { useWords } from '../../../app/locale/useWords.ts'
import { useBalanceVeil, useDayRules } from '../../day-rules/index.ts'
import { usePauseLine } from '../../day-pause/index.ts'
import { PLAN_CONDITIONS_WORDS, stripCondition } from '../../plan-conditions/index.ts'
import { SURVIVE_WORDS, surviveNotices } from '../../survive/index.ts'
import { useDayGuard } from '../dayGuard.tsx'
import { LIVE_GUARD_WORDS } from '../locale/index.ts'
import { guardNowOf, type GuardNow } from './guardNow.ts'

/**
 * **The guard's now for one of its hosts** (GUARD-BOX-1 §2.1, D-1141) — the side box, and the faint line's tooltip and
 * disclosure: each reads the day's one guard read (`DayGuardScope`) and hands `guardNowOf` the same inputs, so all three
 * say the same thing. **Today only**: a past day, or a read still on its way, is null. The veil is read here, by every host,
 * for `today` (A6): hidden, no figure is money.
 *
 * `noInstrument` is the host's: under the strip's «no instrument» line (TERM-1) the clock's sentence is that line's, not
 * the guard's; the box, which stands apart from it, says the clock as it is.
 */
export function useGuardNow({ accountId, today, currency, noInstrument }: {
  accountId: string
  today: string
  currency: string
  noInstrument: boolean
}): GuardNow | null {
  const words = useWords(LIVE_GUARD_WORDS)
  const surviveWords = useWords(SURVIVE_WORDS)
  const conditionWords = useWords(PLAN_CONDITIONS_WORDS)
  const guard = useDayGuard()
  const live = guard?.live === true
  const rules = useDayRules(accountId)
  const veiled = useBalanceVeil(accountId).veiled(today)
  const pause = usePauseLine(live ? accountId : null)
  const data = live ? (guard.alerts.data ?? null) : null
  if (data === null) return null
  const notices = surviveNotices(data.guard, accountId, data.rule_findings, surviveWords)
  return guardNowOf({
    status: data.guard, accountId, currency, veiled, rules, alerts: data.alerts, pause, noInstrument,
    condition: stripCondition(data.plan_conditions ?? [], conditionWords), survive: notices.survive, ruleFindings: notices.rules,
  }, words)
}
