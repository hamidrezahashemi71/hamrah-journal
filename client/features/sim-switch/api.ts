import { SIM_ENGINE_API, SimEngineStatusSchema, SimPickedFileSchema, type SimEngineStatus, type SimSettings } from '../../../shared/sim/engine.ts'

/**
 * **His journal's calls about the simulator** (SIM-3, D-750) — to his own server, never to the simulator's: the
 * engine's state, start, stop, the window's heartbeat, the two settings and the file dialog.
 */
async function statusFrom(response: Response): Promise<SimEngineStatus> {
  const body: unknown = await response.json()
  if (!response.ok) {
    const error = typeof body === 'object' && body !== null && 'error' in body ? String(body.error) : `HTTP ${String(response.status)}`
    throw new Error(error)
  }
  return SimEngineStatusSchema.parse(body)
}

const post = (route: string, body?: unknown): Promise<Response> => fetch(`${SIM_ENGINE_API}${route}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body === undefined ? null : JSON.stringify(body),
})

export const readSimEngine = async (): Promise<SimEngineStatus> => statusFrom(await fetch(SIM_ENGINE_API))
export const startSimEngine = async (): Promise<SimEngineStatus> => statusFrom(await post('/start'))
export const stopSimEngine = async (): Promise<SimEngineStatus> => statusFrom(await post('/stop'))
export const heartbeatSimEngine = async (): Promise<void> => { await post('/heartbeat') }

export const saveSimSettings = async (settings: SimSettings): Promise<SimEngineStatus> => statusFrom(await fetch(`${SIM_ENGINE_API}/settings`, {
  method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(settings),
}))

export async function pickBarFile(): Promise<string | null> {
  const response = await post('/pick-file')
  return response.ok ? SimPickedFileSchema.parse(await response.json()).path : null
}
