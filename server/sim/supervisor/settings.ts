import fs from 'node:fs'

import type { SimSettings } from '../../../shared/sim/engine.ts'
import { DEFAULT_SIM_CONFIG, SimLaunchConfigSchema, type SimLaunchConfig, type SimLayout } from '../launch-config.ts'

/**
 * **`sim.json` as a page, not a file he opens** (SIM-3 item 2, D-753). The file stays the simulator's one config —
 * `pnpm sim` and the supervisor both start from it — and the page changes only its bar file and broker offset; the
 * account, the symbol and the ports keep their file values. The last bar file he picked is the one the file holds, so
 * the next start (and the next file dialog) begins there.
 */

/** The config as it stands, or the default `pnpm sim` would write — read only, so a status never writes a file. */
export function currentSimConfig(layout: SimLayout): SimLaunchConfig {
  if (!fs.existsSync(layout.config)) return DEFAULT_SIM_CONFIG
  const parsed = SimLaunchConfigSchema.safeParse(JSON.parse(fs.readFileSync(layout.config, 'utf8')))
  if (!parsed.success) throw new Error(`${layout.config} is not a SIM config: ${parsed.error.message}`)
  return parsed.data
}

export function settingsOf(config: SimLaunchConfig): SimSettings {
  return { bars: config.bars, broker_offset_minutes: config.broker_offset_minutes }
}

/** Writes his two settings over the file's (or the default's) other fields; the whole is parsed again before it is written. */
export function writeSimSettings(layout: SimLayout, settings: SimSettings): SimLaunchConfig {
  const next = SimLaunchConfigSchema.parse({ ...currentSimConfig(layout), ...settings })
  fs.mkdirSync(layout.root, { recursive: true })
  fs.writeFileSync(layout.config, `${JSON.stringify(next, null, 2)}\n`)
  return next
}

/** The day to play, and whether it starts with its dates hidden (a random day's are); the rest of the file kept. */
export function writeSimDay(layout: SimLayout, day: string, hidden: boolean): SimLaunchConfig {
  const next = SimLaunchConfigSchema.parse({ ...currentSimConfig(layout), day, hide_dates: hidden })
  fs.mkdirSync(layout.root, { recursive: true })
  fs.writeFileSync(layout.config, `${JSON.stringify(next, null, 2)}\n`)
  return next
}

export function barsFound(config: SimLaunchConfig): boolean {
  try {
    return fs.statSync(config.bars).isFile()
  } catch {
    return false
  }
}
