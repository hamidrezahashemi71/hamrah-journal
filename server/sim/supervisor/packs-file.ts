import fs from 'node:fs'
import path from 'node:path'

import { DEFAULT_SIM_PACKS, SimPacksSchema, type SimPacks } from '../../../shared/sim/packs.ts'

/**
 * **`<SIM root>/packs.json`, read and written for the page** (SIM-3 item 3, D-755). Absent, the packs are the default
 * (nothing is written until he saves). He edits the file's text; it is saved only when it parses and holds a valid
 * list — otherwise nothing is written and the answer says where it is wrong, by line and column or by field.
 */
export const PACKS_FILE = 'packs.json'

export type PacksAnswer = { readonly ok: true; readonly packs: SimPacks; readonly text: string } | { readonly ok: false; readonly error: string }

export function readPacks(root: string): PacksAnswer {
  const file = path.join(root, PACKS_FILE)
  if (!fs.existsSync(file)) return { ok: true, packs: DEFAULT_SIM_PACKS, text: `${JSON.stringify(DEFAULT_SIM_PACKS, null, 2)}\n` }
  const text = fs.readFileSync(file, 'utf8')
  const parsed = parsePacks(text)
  return parsed.ok ? { ...parsed, text } : { ok: false, error: `${file}: ${parsed.error}` }
}

/** The text as packs, or where it is wrong. Pure: the page's own words are passed in, never a file read here. */
export function parsePacks(text: string): { readonly ok: true; readonly packs: SimPacks } | { readonly ok: false; readonly error: string } {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch (cause: unknown) {
    return { ok: false, error: `not JSON: ${cause instanceof Error ? cause.message : String(cause)}` }
  }
  const result = SimPacksSchema.safeParse(json)
  if (result.success) return { ok: true, packs: result.data }
  const first = result.error.issues[0]
  const where = first === undefined || first.path.length === 0 ? 'the file' : first.path.map(String).join('.')
  return { ok: false, error: `${where}: ${first?.message ?? 'not a list of packs'}` }
}

export function writePacks(root: string, text: string): PacksAnswer {
  const parsed = parsePacks(text)
  if (!parsed.ok) return parsed
  fs.mkdirSync(root, { recursive: true })
  const written = `${JSON.stringify(parsed.packs, null, 2)}\n`
  fs.writeFileSync(path.join(root, PACKS_FILE), written)
  return { ok: true, packs: parsed.packs, text: written }
}
