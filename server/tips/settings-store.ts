import fs from 'node:fs'
import path from 'node:path'

import { DEFAULT_TIP_SETTINGS, TipSettingsSchema, type TipSettings } from '../../shared/schemas/tip-settings.ts'

/**
 * **The tips' settings, in `<data root>/tips.json`** (MENTOR-1B) — the app-language file's way (`app-language.ts`, D-564):
 * a preference of this machine, not journal data, so no column, no migration and **in no backup**; a restore leaves it
 * as it is. Written whole beside, then renamed. A file missing, unreadable or out of range reads as the defaults — the
 * settings block says so — and is never repaired behind his back: the next save writes it whole.
 */
export interface TipSettingsStore {
  read(): TipSettings
  write(settings: TipSettings): void
}

export const TIP_SETTINGS_FILE = 'tips.json'

export function createTipSettingsStore(dataRoot: string): TipSettingsStore {
  const file = path.join(dataRoot, TIP_SETTINGS_FILE)
  let known: TipSettings | null = null
  return {
    read() {
      if (known !== null) return known
      try {
        const parsed = TipSettingsSchema.safeParse(JSON.parse(fs.readFileSync(file, 'utf8')))
        known = parsed.success ? parsed.data : DEFAULT_TIP_SETTINGS
      } catch {
        known = DEFAULT_TIP_SETTINGS
      }
      return known
    },
    write(settings) {
      const checked = TipSettingsSchema.parse(settings)
      fs.mkdirSync(dataRoot, { recursive: true })
      const temporary = `${file}.${String(process.pid)}.tmp`
      fs.writeFileSync(temporary, `${JSON.stringify(checked)}\n`, 'utf8')
      fs.renameSync(temporary, file)
      known = checked
    },
  }
}
