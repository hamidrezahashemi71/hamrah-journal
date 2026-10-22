import type { Measured } from '../schemas/alert-event.ts'
import type { Alert, Fired, RuleId } from './facts.ts'
import { BASIS_SUBJECT, challengeLevel, type Ceiling, type ChallengeLevel } from './prop-drawdown.ts'
import type { GuardRule } from './rule.ts'

/**
 * **R30 «افت روزانهٔ پراپ» and R31 «افت کل پراپ» — the prop firm's own ceilings** (PROP-2, D-676). The figures are
 * `prop-drawdown.ts`'s; his own R1 and budget are the first alarm, these the ceiling behind them.
 *
 * **Once per change of state, and `alert_events` is the whole memory** — R27's way (D-647). Each row stores the state it
 * moved to (`measured.state`); a rule writes a row only when the state now differs from its last row of the day:
 *
 *   ok → l2 (≥ 60 %)  level 2        l2 → l3 (≥ 80 %)  level 3        l3 → breach (≥ 100 %)  level 3 «نقض»
 *   and back down under each line less five points, the last of them (→ ok) at level 1 — «برگشت»
 *
 * `step` counts the rule's rows so far that day, so a restart handed the same rows back writes none twice. R30 with a
 * start basis that cannot be known says «نامعلوم» once, at level 1, with its reason. R30's frozen start equity is a
 * row of its own (`subject 'basis'`, level 1, so it goes to no one) and is not a state. Both are silent while off.
 */
type State = ChallengeLevel | 'unknown'

const LEVEL: Readonly<Record<State, 1 | 2 | 3>> = { ok: 1, unknown: 1, l2: 2, l3: 3, breach: 3 }
const STATES: readonly string[] = ['l2', 'l3', 'breach', 'unknown']

/** The rule's state rows so far today, and the state the last one moved to; `ok` before the first. */
function memoryOf(fired: readonly Fired[], rule: RuleId): { readonly rows: number; readonly state: State } {
  const mine = fired.filter((one) => one.rule === rule && one.subject === '').sort((a, b) => a.step - b.step)
  const state = mine.at(-1)?.measured?.state
  return { rows: mine.length, state: typeof state === 'string' && STATES.includes(state) ? (state as State) : 'ok' }
}

function moved(rule: RuleId, fired: readonly Fired[], state: State, measured: Measured): Alert[] {
  const memory = memoryOf(fired, rule)
  if (state === memory.state) return []
  return [{ rule, level: LEVEL[state], subject: '', step: memory.rows, measured: { state, ...measured } }]
}

function judged(rule: RuleId, fired: readonly Fired[], ceiling: Ceiling, measured: Measured): Alert[] {
  const previous = memoryOf(fired, rule).state
  const state = challengeLevel(ceiling.used_minor, ceiling.limit_minor, previous === 'unknown' ? 'ok' : previous)
  return moved(rule, fired, state, {
    used_minor: ceiling.used_minor, limit_bp: ceiling.limit_bp, limit_minor: ceiling.limit_minor, base_minor: ceiling.base_minor, ...measured,
  })
}

export const r30DailyDrawdown: GuardRule = {
  id: 'R30',
  judge({ facts, propDrawdown, fired }) {
    if (facts.settings.prop_daily_dd_max_bp === null) return []
    if (propDrawdown === null || propDrawdown.daily === null) return 'unavailable'
    const { daily } = propDrawdown
    const frozen: Alert[] = daily.freeze === null ? [] : [{
      rule: 'R30', level: 1, subject: BASIS_SUBJECT, step: 0,
      measured: { basis_minor: daily.freeze, seconds_after_midnight: facts.brokerNowUnix - facts.dayStartUnix },
    }]
    if (daily.basis.state === 'unknown' || daily.ceiling === null) {
      const reason = daily.basis.state === 'unknown' ? daily.basis.reason : 'carried-over'
      return [...frozen, ...moved('R30', fired, 'unknown', { reason, limit_bp: daily.limit_bp, basis: daily.setting })]
    }
    return [...frozen, ...judged('R30', fired, daily.ceiling, { basis: daily.setting, basis_from: daily.basis.from })]
  },
}

export const r31TotalDrawdown: GuardRule = {
  id: 'R31',
  judge({ facts, propDrawdown, fired }) {
    if (facts.settings.prop_total_dd_max_bp === null) return []
    if (propDrawdown === null || propDrawdown.total === null) return 'unavailable'
    return judged('R31', fired, propDrawdown.total, { mode: propDrawdown.total.mode })
  },
}
