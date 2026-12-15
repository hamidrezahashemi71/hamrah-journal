/**
 * **Which area a source file belongs to: core, one of the nine modules, or the dev tooling** (MOD-0, D-1054).
 *
 * `specs\HAMRAH_MODULES_SPEC_v0.1.md` §2 names each module by the folders it holds today. This is that table as data,
 * with the same-named folders that exist beside them in `shared/` and `server/domain/` — the spec's list is of top-level
 * folders, and a module's pure half living in a layer folder is still the module. Everything else under `client/`,
 * `server/` and `shared/` is **core**. Two readers, one map: the import ratchet's `core-imports-module` rule (C13,
 * `imports-rules.ts`) and the C14 scan, which fails only in core (`style-literals.test.ts`).
 *
 * **`dev`** is neither: `server/dev/` is the gate, the research CLIs and the simulator's recorder — tooling run on this
 * machine, not the product a raw install carries. It may import any module and name any literal.
 *
 * `telegram` is "woven" (§2): its own files are listed; the code it left in settings, the live guard, reminders, tips,
 * cards and the backup schemas is core today, and the ratchets count it there until NOTIF-1 converts it.
 *
 * MOD-1's manifest (§4) may take this map over; until then it is dev tooling, and `module-folders.test.ts` fails a
 * prefix that matches nothing on disk and a file two modules claim.
 */
export const MODULE_IDS = ['executor', 'chart-lines', 'prep', 'signals', 'ai', 'telegram', 'mentor', 'sim', 'breakouts', 'scan'] as const
export type ModuleId = (typeof MODULE_IDS)[number]
export type Area = 'core' | 'dev' | ModuleId

/**
 * Repository-relative prefixes, forward slashes. One ending in `/` is a folder; one that does not is the start of file
 * names in a folder (`server/live/telegram` is `telegram.ts`, `telegram-delivery.ts`, `telegram-text.ts`).
 */
export const MODULE_FOLDERS: Readonly<Record<ModuleId, readonly string[]>> = {
  executor: ['server/executor/', 'shared/executor/', 'client/features/plan-executor/'],
  'chart-lines': ['server/plan-lines/', 'shared/plan-lines/', 'client/features/plan-lines/', 'shared/chart-levels/', 'shared/chart-indicator/'],
  prep: [
    'server/prep/', 'shared/prep/', 'server/domain/prep/', 'client/features/prep/',
    'server/routine/', 'shared/routine/', 'server/domain/routine/', 'client/features/routine/',
  ],
  signals: [
    'server/signals/', 'client/features/signals/', 'shared/sp2l/',
    'server/edge-health/', 'shared/edge-health/', 'client/features/edge-health/',
  ],
  ai: ['server/ai/', 'shared/ai/', 'server/domain/ai/', 'client/features/ai-chat/'],
  telegram: ['server/live/telegram', 'client/features/settings/telegram/', 'client/features/settings/telegram-rules/'],
  mentor: [
    'server/tips/', 'shared/tips/', 'server/domain/tips/', 'client/features/tips/',
    'server/domain/lessons/', 'client/features/lessons/', 'shared/lessons/',
  ],
  sim: ['server/sim/', 'shared/sim/', 'client/features/sim/', 'client/features/sim-switch/'],
  breakouts: ['server/breakouts/', 'shared/breakout/', 'client/features/breakouts/'],
  // SCAN-1 (D-1193, D-1194, D-1195): its folders landed one by one, as each came to exist — the contract, the writer, the switch.
  scan: ['shared/scan/', 'server/scan/', 'client/features/scan/'],
}

export const DEV_FOLDERS: readonly string[] = ['server/dev/']

/** The area of one repository-relative path (forward slashes). Pure. */
export function areaOf(file: string): Area {
  if (DEV_FOLDERS.some((prefix) => file.startsWith(prefix))) return 'dev'
  for (const id of MODULE_IDS) if (MODULE_FOLDERS[id].some((prefix) => file.startsWith(prefix))) return id
  return 'core'
}

/** A regular expression over repository-relative paths matching every module's files — dependency-cruiser's `path`. */
export function modulePathPattern(): string {
  return `^(${MODULE_IDS.flatMap((id) => MODULE_FOLDERS[id]).map(escaped).join('|')})`
}

/** The same for the areas that are not core — modules and dev — so a rule can say "from core" as a `pathNot`. */
export function notCorePathPattern(): string {
  return `^(${[...MODULE_IDS.flatMap((id) => MODULE_FOLDERS[id]), ...DEV_FOLDERS].map(escaped).join('|')})`
}

// `-` and `/` are literal outside a class, and `\-` would be a syntax error under the `u` flag.
const escaped = (prefix: string): string => prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
