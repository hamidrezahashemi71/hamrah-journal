import type { LivePosition } from '../../shared/schemas/live.ts'
import type { LiveSource } from '../terminal/live-source.ts'

/**
 * **The guard's own `GET /live`, remembering the positions it last found open** (SIG-A engine, D-860). The guard reads
 * every tick; the condition engine needs to know which positions MetaTrader holds — so it is handed the guard's last
 * read rather than reading again (one channel, one timer: D-857). Null until a read has come back, and after any read
 * that found no terminal or could not be read: then no plan is taken to hold a position.
 */
export interface RememberingLive extends LiveSource {
  openPositions(): readonly LivePosition[] | null
}

export function rememberingPositions(source: LiveSource): RememberingLive {
  let positions: readonly LivePosition[] | null = null
  return {
    async readLive(signal) {
      const reading = await source.readLive(signal)
      positions = reading.state === 'present' ? reading.snapshot.positions : null
      return reading
    },
    openPositions: () => positions,
  }
}
