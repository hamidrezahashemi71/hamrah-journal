import { brokerDayOfUnix, brokerMidnight, DAY_SECONDS } from '../../../shared/broker-day.ts'

/**
 * **The names an export is filed and labelled by** (AI export, owner's item 9, D-542) — pure.
 *
 * The package is read outside the journal, by an AI and by whoever he shows it to. So it carries **no account number**
 * — only its last four digits — and the folder it is filed in is named from the account's name, made safe for a path.
 */
const LAST_DIGITS = 4
const FALLBACK_ALIAS = 'account'
/** Never a folder name on Windows, whatever its extension. */
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i
const MAX_DAYS = 366

/** `…6938` for 96938 — the last four digits, and nothing that says how many came before. Null for an unbound account. */
export function maskLogin(login: number | null): string | null {
  return login === null ? null : `…${String(login).slice(-LAST_DIGITS)}`
}

/**
 * The account's name as one folder name: letters and digits of any script kept (his names may be Farsi), every run of
 * anything else one `-`, no dot or dash at either end. A name with nothing left in it, or a reserved one, is `account`.
 * It can hold no separator and no `..`, so a package can never be filed outside the export root.
 */
export function aliasOf(name: string): string {
  const safe = name.normalize('NFC').replace(/[^\p{L}\p{N}_]+/gu, '-').replace(/^-+|-+$/g, '')
  return safe === '' || RESERVED.test(safe) ? FALLBACK_ALIAS : safe
}

/**
 * **An account's name with its own number masked** (`data-integrity-reviewer`): he names accounts after their login
 * — `FeneFX-96938` — and the name is the folder and the file's heading. Wherever the full number stands in the name it
 * is cut to its last four digits, the same four `maskLogin` shows, so the package holds the number nowhere.
 */
export function nameWithoutLogin(name: string, login: number | null): string {
  return login === null ? name : name.replaceAll(String(login), String(login).slice(-LAST_DIGITS))
}

const ID_PREFIX = 8

/**
 * **The folder an account's packages are filed in**: its name, number masked, made safe — and, only when another
 * account of the journal would land in the same folder, with the start of its own id after it. Names are not unique,
 * punctuation folds to `-` and Windows folds case, so "Alpari Demo" and "alpari-demo" are one folder; without the
 * suffix each account's export would replace the other's day. An account whose name is its own keeps the plain name.
 */
export function folderOf(account: ExportAccount, all: readonly ExportAccount[]): string {
  const plain = (one: ExportAccount): string => aliasOf(nameWithoutLogin(one.name, one.mt5_account_number)).toLowerCase()
  const alias = aliasOf(nameWithoutLogin(account.name, account.mt5_account_number))
  const shared = all.some((other) => other.id !== account.id && plain(other) === plain(account))
  return shared ? `${alias}-${account.id.slice(0, ID_PREFIX)}` : alias
}

export interface ExportAccount {
  readonly id: string
  readonly name: string
  readonly mt5_account_number: number | null
}

/**
 * Every calendar day from `from` to `to`, both included — or null when the range is backwards or longer than a year,
 * which is a slip and not a request. Calendar arithmetic on the date itself: no clock and no time zone is involved.
 */
export function daysBetween(from: string, to: string): string[] | null {
  const first = brokerMidnight(from)
  const count = (brokerMidnight(to) - first) / DAY_SECONDS + 1
  if (!Number.isInteger(count) || count < 1 || count > MAX_DAYS) return null
  return Array.from({ length: count }, (_unused, index) => brokerDayOfUnix(first + index * DAY_SECONDS))
}
