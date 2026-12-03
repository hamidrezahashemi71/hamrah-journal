import { emptiedSettingsText, SETTINGS_PREFIX } from '../chart-indicator/settings-file.ts'
import { emptiedLevelsText, LEVELS_PREFIX } from '../chart-levels/file.ts'
import { emptiedPlanLinesText, PLAN_LINES_PREFIX } from './file.ts'

/**
 * **The journal's own files in «Hamrah Prep»'s folder, by name** (PLAN-LINES-1, D-960; CHART-1, D-1128) — the three it
 * writes and nothing else: `plans_<login>_<SYMBOL>.csv`, `levels_<login>_<SYMBOL>.csv`, `settings_<login>.csv`. Exact
 * patterns (data-integrity-reviewer's minor 13 on the plan): the indicator's own prep files start with a digit
 * (`shared/prep/csv.ts`) and its status files are `.txt`, so the two sets never meet; the prep watcher passes these by.
 */
const JOURNAL_FILE = new RegExp(String.raw`^(?:(?:${PLAN_LINES_PREFIX}|${LEVELS_PREFIX})[1-9]\d*_[^\\/]+|${SETTINGS_PREFIX}[1-9]\d*)\.csv$`, 'u')

export function isJournalFileName(name: string): boolean {
  return JOURNAL_FILE.test(name)
}

/** Each kind of file's own emptied envelope — one file kind's never stands for another's (the plan's §2.3). */
const EMPTIED: readonly (readonly [string, (text: string) => string | null])[] = [
  [PLAN_LINES_PREFIX, emptiedPlanLinesText], [LEVELS_PREFIX, emptiedLevelsText], [SETTINGS_PREFIX, emptiedSettingsText],
]

/**
 * **A file of the journal's no account asks for any more, emptied** — its header kept, no rows: the chart lets go of what
 * it drew now, not at broker midnight. Null when its bytes are not that file's own kind: then it is left alone.
 */
export function emptiedJournalFile(name: string, bytes: Uint8Array): Uint8Array | null {
  const emptied = EMPTIED.find(([prefix]) => name.startsWith(prefix))?.[1]
  const text = emptied?.(new TextDecoder('utf-8').decode(bytes)) ?? null
  return text === null ? null : new TextEncoder().encode(text)
}
