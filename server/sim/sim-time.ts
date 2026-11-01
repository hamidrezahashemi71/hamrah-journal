import { clockAt, SimClockSchema, type SimClock } from '../../shared/sim/clock.ts'
import { resolveDataRoot } from '../db/paths.ts'
import { JOURNAL_SERVER_PORT } from '../http/listen.ts'
import { instanceOf, simRefusals } from './instance.ts'

/**
 * **The SIM journal's "now" is the replay's clock** (SIM-1, D-735) — a preload, `node --import ./server/sim/sim-time.ts`,
 * which `pnpm sim` passes and nothing else does.
 *
 * Every part of the journal reads the time as `Date.now()` or `new Date()` — about twenty wiring sites on the server
 * (scope-warden condition 1: none of them is changed). So in the SIM process, and only there, those two read the
 * simulated instant instead: T, the broker-clock second (SIM-K1), less the broker's offset — the real-UTC instant at
 * which the broker's clock read T. Then `brokerNowUnix(now, offset)` is T, the journal day, the broker day, the plan
 * sweep's rollover, a quote's age and the recorder heartbeat's freshness all agree with the day being played, and
 * WORK — which never loads this file — is exactly as it was.
 *
 * - **Read once before the journal loads**: a top-level await of the replay's `GET /sim/clock`, so no module ever
 *   sees the real date. A replay that does not answer stops the start here, with its reason.
 * - **Followed without a timer** (D-386): T is computed from the anchor on every read (`clockAt`, SIM-K6), and the
 *   anchor changes only by a control, which reaches the replay through this journal's `/api/sim/clock` — whose answer
 *   is handed to `followClock`. No poll.
 * - **Only the no-argument forms change.** `new Date(x)` and `Date.parse` still mean what they say; a timer still runs
 *   on real time (the guard's 5 s tick is five real seconds, whatever the speed).
 * - **It refuses to load outside SIM**: an import from WORK would move his real journal's clock.
 */
if (instanceOf(process.env) !== 'SIM') {
  throw new Error('server/sim/sim-time.ts moves the clock, and only the SIM journal (HAMRAH_INSTANCE=SIM) may load it (D-735)')
}

const RealDate = Date
/** The host's own clock, which nothing here moves — what times a pair of reads a real minute apart (D-880). */
export const realNowMs = (): number => RealDate.now()
const SECOND_MS = 1000
const MINUTE_S = 60

export const SIM_CLOCK_MARK = Symbol.for('hamrah.sim-clock')

async function readClock(connectorUrl: string): Promise<SimClock> {
  const response = await fetch(`${connectorUrl.replace(/\/+$/, '')}/sim/clock`, { redirect: 'error', signal: AbortSignal.timeout(10_000) })
  if (!response.ok) throw new Error(`the replay's clock answered ${String(response.status)}`)
  return SimClockSchema.parse(await response.json())
}

// The instance's refusals before the first read, so a start pointed at his connector sends it nothing — `main.ts`
// would refuse the same start, but only after this module had already asked (data-integrity-reviewer, SIM-1).
const early = simRefusals(process.env, Number(process.env.PORT ?? JOURNAL_SERVER_PORT), resolveDataRoot(process.env))
if (early.length > 0) throw new Error(['hamrah SIM refused to start:', ...early.map((problem) => `  - ${problem}`)].join('\n'))

const connectorUrl = process.env.HAMRAH_CONNECTOR_URL?.trim() ?? ''
let current: SimClock
try {
  current = await readClock(connectorUrl)
} catch (cause: unknown) {
  throw new Error(`hamrah SIM refused to start: the replay at ${connectorUrl || '(unset)'} gave no clock — ${cause instanceof Error ? cause.message : String(cause)}`, { cause })
}

/** The simulated instant, in real-UTC milliseconds: T less the broker's offset (SIM-K1). */
export function simNowMs(): number {
  return (clockAt(current.anchor, realNowMs()) - current.broker_offset_minutes * MINUTE_S) * SECOND_MS
}

/** Takes the replay's latest answer — every control's, and every read of `/api/sim/clock`. */
export function followClock(clock: SimClock): void {
  current = clock
}

export function currentClock(): SimClock {
  return current
}

const SimDate = new Proxy(RealDate, {
  construct(target, args: unknown[], newTarget) {
    return Reflect.construct(target, args.length === 0 ? [simNowMs()] : args, newTarget) as object
  },
  // `Date()` called without `new` is a string of "now".
  apply() {
    return new RealDate(simNowMs()).toString()
  },
  get(target, property, receiver) {
    return property === 'now' ? simNowMs : Reflect.get(target, property, receiver) as unknown
  },
})
globalThis.Date = SimDate
Object.defineProperty(globalThis, SIM_CLOCK_MARK, { value: true })
