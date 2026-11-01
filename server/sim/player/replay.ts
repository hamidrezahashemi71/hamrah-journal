import { DealsSnapshotSchema, type DealsSnapshot } from '../../../shared/schemas/deal.ts'
import {
  PlayerPlacedSchema, PlayerStateSchema, PlayerSteppedSchema, SIM_PLAYER_DEALS_PATH, SIM_PLAYER_PATH,
  type PlayerOrder, type PlayerState, type PlayerStepped,
} from '../../../shared/sim/player/protocol.ts'

/**
 * **The replay's player book, as the SIM journal's player drives it** (SIM-4, HAMRAH_SIM_SPEC.md §8) — the only caller of
 * `/sim/player`. A refusal (a 400) or a replay that does not answer throws, with the replay's own sentence: the pass
 * catches it, says it, and tries again on its next look — it never guesses past one.
 */
export interface PlayerReplay {
  state(): Promise<PlayerState>
  step(through: number): Promise<PlayerStepped>
  place(order: PlayerOrder): Promise<number>
  deals(from: number, to: number): Promise<DealsSnapshot>
}

const TIMEOUT_MS = 10_000

export function createPlayerReplay(connectorUrl: string): PlayerReplay {
  const base = connectorUrl.replace(/\/+$/, '')
  async function call(path: string, body?: unknown): Promise<unknown> {
    const response = await fetch(`${base}${path}`, {
      method: body === undefined ? 'GET' : 'POST', redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS),
      ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    })
    const answer: unknown = await response.json()
    if (!response.ok) throw new Error(`the replay refused ${path}: ${JSON.stringify(answer)}`)
    return answer
  }
  return {
    state: async () => PlayerStateSchema.parse(await call(SIM_PLAYER_PATH)),
    step: async (through) => PlayerSteppedSchema.parse(await call(SIM_PLAYER_PATH, { op: 'step', through })),
    place: async (order) => PlayerPlacedSchema.parse(await call(SIM_PLAYER_PATH, { op: 'place', ...order })).ticket,
    deals: async (from, to) => DealsSnapshotSchema.parse(await call(`${SIM_PLAYER_DEALS_PATH}?from=${String(from)}&to=${String(to)}`)),
  }
}
