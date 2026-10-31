import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { SIM_WORK_INSTRUMENTS_API } from '../../../shared/sim/work-instruments.ts'
import type { SimLayout } from '../launch-config.ts'
import { currentSimConfig } from './settings.ts'

const HAND_OVER_TIMEOUT_MS = 5_000
/** A SIM journal that answers its health before the replay serves the specification is asked again, this many times. */
export const HAND_OVER_TRIES = 5

export interface HandOverInput {
  /** Its `sim.json` names the symbol played. */
  readonly layout: SimLayout
  readonly read: (symbol: string) => readonly Instrument[]
  readonly report: (cause: unknown) => void
}

/**
 * **His trade-proved definitions of the played symbol, handed to the simulator's journal as it starts** (UX-7 item 9,
 * D-841): read from his journal by `read`, posted to the SIM journal's own route on its own port, judged there against
 * its own reading (`server/sim/work-instruments.ts`). Never throws — a failure is reported, and the simulator then
 * waits for a proof of its own, as before. True when the SIM journal judged them (whatever it decided); false when it
 * could not yet — its replay unread, its account unbound — or did not answer.
 */
export async function handOverDefinitions(port: number, input: HandOverInput): Promise<boolean> {
  try {
    const symbol = currentSimConfig(input.layout).symbol.name
    const response = await fetch(`http://127.0.0.1:${String(port)}${SIM_WORK_INSTRUMENTS_API}`, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(HAND_OVER_TIMEOUT_MS),
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ symbol, sources: input.read(symbol) }),
    })
    if (!response.ok) throw new Error(`the simulator's journal answered ${String(response.status)} to his definitions`)
    const { outcome } = (await response.json()) as { outcome?: unknown }
    return outcome !== 'unread'
  } catch (cause: unknown) {
    input.report(cause)
    return false
  }
}

/**
 * **Once per start** — and again on the supervisor's next read while the SIM journal could not judge yet, at most
 * `HAND_OVER_TRIES` times (data-integrity-reviewer, UX-7). Concurrent reads share the one in flight; `reset` is the
 * engine's exit, so the next start hands over afresh.
 */
export function createHandOver(input: HandOverInput, post: typeof handOverDefinitions = handOverDefinitions): { once(port: number): Promise<void>; reset(): void } {
  let inFlight: Promise<void> | null = null
  let done = false
  let tries = 0
  return {
    once(port) {
      if (done || tries >= HAND_OVER_TRIES) return Promise.resolve()
      inFlight ??= (tries += 1, post(port, input).then((judged) => { done = judged; inFlight = null }))
      return inFlight
    },
    reset() {
      inFlight = null
      done = false
      tries = 0
    },
  }
}
