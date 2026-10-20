import type { Measured } from '../schemas/alert-event.ts'
import type { LivePosition } from '../schemas/live.ts'
import { groupSubject, type Alert, type Fired, type RuleId } from './facts.ts'
import { propLevel, type PropFigures, type PropLevel } from './prop.ts'
import type { GuardContext, GuardRule } from './rule.ts'

/**
 * **R27 «ریسک باز» and R28 «ضرر شناور» — the prop firm's two limits** (PROP-1, D-647). The figures are `prop.ts`'s.
 *
 * **Once per change of state, and `alert_events` is the whole memory.** Each row stores the state it moved to
 * (`measured.state`); a rule compares the state now with its last row of the broker day, and writes a row only when the
 * two differ:
 *
 *   ok → warn (≥ 80 %)       level 2           warn → breach (≥ 100 %)   level 3
 *   breach → warn (< 95 %)   level 2           warn → ok (< 75 %)        level 1 — «برگشت», the row that lets it fire again
 *
 * `step` is the count of the rule's rows so far that day, so every row is its own and a restart, handed the same rows
 * back, writes none of them twice. A new broker day starts at `ok`.
 *
 * **R27 with a position that has no stop** (owner's answer, 2026-10-20): the open risk is «نامعلوم», said once at
 * level 1 — R3 is already paging at level 3. Only once R3's own grace has passed: a stop the order sets a second after
 * the fill is not a state. An unpriced symbol, or an opening deal not in the read, is «نامعلوم» at once.
 *
 * A floating profit is a loss of 0: R28 never fires on it. Both are silent while their setting is null.
 */
type R27State = PropLevel | 'unknown'

const LEVEL: Readonly<Record<R27State, 1 | 2 | 3>> = { ok: 1, unknown: 1, warn: 2, breach: 3 }

/** The rule's rows so far today, and the state the last one moved to; `ok` before the first. */
function memoryOf(fired: readonly Fired[], rule: RuleId): { readonly rows: number; readonly state: R27State } {
  const mine = fired.filter((one) => one.rule === rule).sort((a, b) => a.step - b.step)
  const state = mine.at(-1)?.measured?.state
  return { rows: mine.length, state: state === 'warn' || state === 'breach' || state === 'unknown' ? state : 'ok' }
}

function moved(rule: RuleId, fired: readonly Fired[], state: R27State, measured: Measured): readonly Alert[] {
  const memory = memoryOf(fired, rule)
  if (state === memory.state) return []
  return [{ rule, level: LEVEL[state], subject: '', step: memory.rows, measured: { state, ...measured } }]
}

const ticketsOf = (positions: readonly LivePosition[]): string => groupSubject(positions.map((position) => position.ticket))

const limitFigures = (prop: PropFigures, limit: { readonly limit_bp: number; readonly limit_minor: number }): Measured => ({
  limit_bp: limit.limit_bp, limit_minor: limit.limit_minor, basis: prop.basis, basis_minor: prop.basis_minor,
})

/** Still inside R3's grace: every stopless position opened less than its seconds ago. */
function stopStillComing({ facts }: GuardContext): boolean {
  const grace = facts.settings.no_stop_seconds
  const stopless = facts.positions.filter((position) => position.stop_scaled === null)
  return grace !== null && stopless.every((position) => facts.brokerNowUnix - position.opened_broker_time_unix < grace)
}

export const r27OpenRisk: GuardRule = {
  id: 'R27',
  judge(context) {
    const { facts, prop, fired } = context
    if (facts.settings.prop_open_risk_max_bp === null) return []
    if (prop === null || prop.open_risk === null) return 'unavailable'
    const limit = prop.open_risk

    if (limit.used.state === 'unknown') {
      if (limit.used.reason === 'no-stop' && stopStillComing(context)) return []
      const stopless = facts.positions.filter((position) => position.stop_scaled === null)
      return moved('R27', fired, 'unknown', {
        reason: limit.used.reason, tickets: ticketsOf(limit.used.reason === 'no-stop' ? stopless : facts.positions), ...limitFigures(prop, limit),
      })
    }
    const previous = memoryOf(fired, 'R27').state
    const state = propLevel(limit.used.open_risk_minor, limit.limit_minor, previous === 'unknown' ? 'ok' : previous)
    return moved('R27', fired, state, {
      open_risk_minor: limit.used.open_risk_minor, open_positions: facts.positions.length, tickets: ticketsOf(facts.positions), ...limitFigures(prop, limit),
    })
  },
}

export const r28FloatingLoss: GuardRule = {
  id: 'R28',
  judge({ facts, prop, fired }) {
    if (facts.settings.prop_floating_loss_max_bp === null) return []
    if (prop === null || prop.floating === null) return 'unavailable'
    const limit = prop.floating
    const previous = memoryOf(fired, 'R28').state
    const state = propLevel(limit.loss_minor, limit.limit_minor, previous === 'unknown' ? 'ok' : previous)
    return moved('R28', fired, state, {
      floating_loss_minor: limit.loss_minor, open_positions: facts.positions.length, tickets: ticketsOf(facts.positions), ...limitFigures(prop, limit),
    })
  },
}
