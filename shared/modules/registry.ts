import { manifest as ai } from './areas/ai.ts'
import { manifest as backup } from './areas/backup.ts'
import { manifest as breakouts } from './areas/breakouts.ts'
import { manifest as chartLines } from './areas/chart-lines.ts'
import { manifest as executor } from './areas/executor.ts'
import { manifest as journal } from './areas/journal.ts'
import { manifest as langFa } from './areas/lang-fa.ts'
import { manifest as mentor } from './areas/mentor.ts'
import { manifest as metatrader } from './areas/metatrader.ts'
import { manifest as prep } from './areas/prep.ts'
import { manifest as reminders } from './areas/reminders.ts'
import { manifest as risk } from './areas/risk.ts'
import { manifest as scan } from './areas/scan.ts'
import { manifest as settings } from './areas/settings.ts'
import { manifest as signals } from './areas/signals.ts'
import { manifest as sim } from './areas/sim.ts'
import { manifest as stats } from './areas/stats.ts'
import { manifest as telegram } from './areas/telegram.ts'
import { AREA_IDS, type AreaId, type ModuleManifest } from './manifest.ts'

/**
 * **The registry: every area's manifest, once** (MOD-1, D-1057). A total record over `AREA_IDS`, so an id with no
 * manifest is a type error; `registry.test.ts` holds each manifest's `id` to its key, `requires` to registered ids with
 * no cycle, and every `kind` to `'core'` but `scan`'s, the first module (SCAN-1, D-1192). The facts are held to the code by
 * `egress.test.ts`, `secrets.test.ts` and `tables.integration.test.ts`.
 */
const BY_ID: Readonly<Record<AreaId, ModuleManifest>> = {
  journal, stats, risk, metatrader, backup, settings, reminders,
  executor, 'chart-lines': chartLines, prep, signals, ai, telegram, mentor, sim, breakouts, scan, 'lang-fa': langFa,
}

/** Every manifest, in `AREA_IDS`' order — the order Settings → «افزونه‌ها» lists them. */
export const MANIFESTS: readonly ModuleManifest[] = AREA_IDS.map((id) => BY_ID[id])

export function manifestOf(id: AreaId): ModuleManifest {
  return BY_ID[id]
}

export { AREA_IDS, type AreaId, type ExternalArtifact, type ModuleManifest } from './manifest.ts'
