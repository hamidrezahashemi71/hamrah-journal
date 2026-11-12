import { FROZEN_AT_VARIABLE, frozenClock } from './harness.ts'

/**
 * **One fixed instant for an OPT golden or visual run** (OPT-0) — a preload, `node --import ./opt/lib/frozen-clock.ts`,
 * which only `opt/lib/server-process.ts` passes, and only for a run given `frozenAt`.
 *
 * A golden file (day.md, the analytics CSVs, a backup's manifest) and a screenshot must come out byte-identical from the
 * same fixture on two different days; every "now" the journal reads — `Date.now()` and a bare `new Date()`, about twenty
 * wiring sites — would make them differ. So, in that process only, those two return `OPT_FROZEN_AT`. `new Date(x)` and
 * `Date.parse` still mean what they say, and timers still run on real time. The same Proxy as the simulator's clock
 * (`server/sim/sim-time.ts`, D-735), frozen rather than following a replay.
 *
 * **It refuses to load anywhere but an OPT run** (`frozenClock`, pinned by `opt/harness.test.ts`): a journal outside
 * `opt/out/runs/`, his ports or a test run's, the simulator, or no instant — and the start stops here, before any module
 * of the journal has read the time.
 */
const verdict = frozenClock(process.env)
if (!verdict.ok) {
  throw new Error(`opt/lib/frozen-clock.ts refused to load: ${verdict.reason} (${FROZEN_AT_VARIABLE} pins the clock of an OPT run only)`)
}

const RealDate = Date
const frozenAtMs = verdict.atMs
const frozenNow = (): number => frozenAtMs

const FrozenDate = new Proxy(RealDate, {
  construct(target, args: unknown[], newTarget) {
    return Reflect.construct(target, args.length === 0 ? [frozenAtMs] : args, newTarget) as object
  },
  // `Date()` called without `new` is a string of "now".
  apply() {
    return new RealDate(frozenAtMs).toString()
  },
  get(target, property, receiver) {
    return property === 'now' ? frozenNow : (Reflect.get(target, property, receiver) as unknown)
  },
})
globalThis.Date = FrozenDate
