import { INDICATOR_KEY, INDICATOR_VALUE } from '../schemas/chart-indicator.ts'

/**
 * **The journal's settings file — what «اندیکاتور» overrides of the indicator's display inputs** (CHART-1, D-1128; the
 * plan's §2.2–2.3). Pure. One file per bound login, `settings_<login>.csv`; the indicator applies only its own login's,
 * and an absent key is its input's value. Only display settings ever travel here — never a computation input
 * (`OrEnd`, `BrokerDayEnd` …), which would change the 09:30 file the journal imports.
 *
 * ```
 * #hamrah-indicator v1,<login>
 * key,value
 * day_hl,1
 * #end,<rows>
 * ```
 *
 * - **ASCII, CRLF, written whole** (`#end,<rows>` last); no override is still a file — "nothing set" and "not written"
 *   are two different things.
 * - **The keys are the indicator's own** (it declares them in its status file, session 2) — no key is named here (C14).
 *   Sorted, so two journals with one set write the same bytes. Flags `0`/`1`, hundredths as integers, colours `#rrggbb`,
 *   a choice as its word.
 * - **A pair the file cannot carry is skipped and said** — never a thrown file.
 */

export const SETTINGS_PREFIX = 'settings_'
export const SETTINGS_HEAD = '#hamrah-indicator v1'
export const SETTINGS_COLUMNS = 'key,value'
const EOL = '\r\n'

export interface SettingsFile {
  readonly login: number
  /** His overrides, key to value — the store's (session 2); none until then. */
  readonly values: Readonly<Record<string, string>>
}

/** `settings_<login>.csv` — one per login: the indicator reads its own. */
export function settingsFileName(login: number): string {
  return `${SETTINGS_PREFIX}${String(login)}.csv`
}

const KEY = INDICATOR_KEY
const VALUE = INDICATOR_VALUE

/** The whole file as text, and the keys it left out. Throws only on a login no file could carry. */
export function settingsText(file: SettingsFile): { readonly text: string; readonly skipped: readonly string[] } {
  if (!Number.isInteger(file.login) || file.login <= 0) throw new Error(`a settings file for ${String(file.login)} cannot be written`)
  const skipped: string[] = []
  const lines: string[] = []
  for (const key of Object.keys(file.values).sort()) {
    const value = file.values[key] ?? ''
    if (KEY.test(key) && VALUE.test(value)) lines.push(`${key},${value}`)
    else skipped.push(key)
  }
  const text = [`${SETTINGS_HEAD},${String(file.login)}`, SETTINGS_COLUMNS, ...lines, `#end,${String(lines.length)}`]
    .map((line) => `${line}${EOL}`)
    .join('')
  return { text, skipped }
}

/** **A settings file no login asks for any more, emptied** — every override gone, the header kept. Null when not one. */
export function emptiedSettingsText(text: string): string | null {
  const head = text.split(EOL)[0] ?? ''
  if (!head.startsWith(`${SETTINGS_HEAD},`) || !/^[ -~]+$/.test(head)) return null
  return [head, SETTINGS_COLUMNS, '#end,0'].map((line) => `${line}${EOL}`).join('')
}
