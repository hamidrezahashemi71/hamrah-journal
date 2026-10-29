import { SIM_ENGINE_API, SimEngineStatusSchema, SimPickedFileSchema, type SimDayChoice, type SimEngineStatus, type SimSettings } from '../../../shared/sim/engine.ts'
import { SIM_PACKS_API, SimDaysSchema, SimPacksSchema, type SimDays, type SimPacks } from '../../../shared/sim/packs.ts'

/**
 * **His journal's calls about the simulator** (SIM-3, D-750) — to his own server, never to the simulator's: the
 * engine's state, start, stop, the window's heartbeat, the two settings and the file dialog.
 */
const errorIn = (body: unknown, response: Response): Error =>
  new Error(typeof body === 'object' && body !== null && 'error' in body ? String(body.error) : `HTTP ${String(response.status)}`)

async function statusFrom(response: Response): Promise<SimEngineStatus> {
  const body: unknown = await response.json()
  if (!response.ok) throw errorIn(body, response)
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

/** `null` is a dialog he closed; a refused request throws (DS-2 item 00, D-823) — it used to read as the same `null`. */
export async function pickBarFile(): Promise<string | null> {
  const response = await post('/pick-file')
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) throw errorIn(body, response)
  return SimPickedFileSchema.parse(body).path
}

/** The day picker (SIM-3 item 3): the bar file's days, the day to play, his packs as data. */
export const readSimDays = async (): Promise<SimDays> => SimDaysSchema.parse(await (await fetch(`${SIM_ENGINE_API}/days`)).json())

export const playSimDay = async (choice: SimDayChoice): Promise<SimEngineStatus> => statusFrom(await post('/day', choice))

export interface PacksRead {
  readonly packs: SimPacks | null
  readonly text: string
  readonly error: string | null
}

async function packsFrom(response: Response): Promise<PacksRead> {
  const body = (await response.json()) as { packs?: unknown; text?: unknown; error?: unknown }
  if (!response.ok) return { packs: null, text: '', error: typeof body.error === 'string' ? body.error : `HTTP ${String(response.status)}` }
  return { packs: SimPacksSchema.parse(body.packs), text: typeof body.text === 'string' ? body.text : '', error: null }
}

export const readSimPacks = async (): Promise<PacksRead> => packsFrom(await fetch(SIM_PACKS_API))

export const saveSimPacks = async (text: string): Promise<PacksRead> => packsFrom(await fetch(SIM_PACKS_API, {
  method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }),
}))