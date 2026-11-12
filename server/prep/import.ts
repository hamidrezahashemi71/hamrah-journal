import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { definitionFor } from '../../shared/instrument-definition.ts'
import { prepAccountOf } from '../../shared/prep/account.ts'
import { parsePrepFile, scalePrep, type PrepRefusal } from '../../shared/prep/csv.ts'
import { newsWindowsOf } from '../../shared/prep/news-windows.ts'
import { CreateCardInputSchema } from '../../shared/schemas/card-input.ts'
import type { GuardStatus } from '../../shared/live-guard/status.ts'
import type { PrepLevelRow, PrepRunRow } from '../../shared/schemas/prep.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { prepCardBody } from '../domain/prep/card-body.ts'
import { headerCallDay } from '../http/account-broker-day.ts'
import { createCardNow } from '../http/card-write-routes.ts'
import { newsDayOf } from '../http/news-day-routes.ts'
import type { CalendarSource } from '../live/calendar-source.ts'
import { accountBoundTo } from '../repository/accounts.ts'
import { listInstruments } from '../repository/instruments.ts'
import { addPrepRun, findPrepRun, linkPrepCard, listPrepLevels } from '../repository/prep.ts'

/**
 * **One indicator file into the journal — the run, its levels and its card, in one transaction, once** (PREP-1, D-940).
 *
 * 1. Read whole (`parsePrepFile`); a file being written is `partial` — tried again on the next look, never reported.
 * 2. Its login names the account (a live one: an archived account takes nothing), and its symbol must be one of that
 *    account's instruments — whose scale its figures are read at, digit for digit (`scalePrep`).
 * 3. **The first file wins** (UNIQUE in 0061): a run the day already has is `same` when the file says what it said —
 *    the indicator rewrites the same bytes on every re-init — and `differs` otherwise, refused and kept as it was.
 * 4. A file of **today's** broker day (`headerCallDay`, the day his header's calls are filed under) also writes the card
 *    «پرپ خودکار 09:30» and links it; a file of an earlier day is kept as facts, with no card — the day is over.
 * 5. **What the journal may yet learn is waited for, never refused** (`data-integrity-reviewer`, PREP-1): a login no live
 *    account holds yet, a symbol it has not defined yet, and an account whose broker clock was never measured — so
 *    "today" cannot be named — are `waiting`: nothing is written, and the next look tries again. Importing such a file
 *    as facts would have frozen it card-less for good (the first file wins).
 *
 * Nothing here computes a level: every figure is the file's (the amendment's "one computation").
 */
export interface PrepImportDeps {
  readonly db: Db
  readonly calendar: CalendarSource | undefined
  /** The guard's last status — the account line's figures, when it watches this account. */
  readonly status: () => GuardStatus
  readonly now: () => Date
  readonly newId: () => string
}

export type PrepImport =
  | { readonly state: 'imported'; readonly run_id: string; readonly card_id: string | null }
  | { readonly state: 'same' }
  | { readonly state: 'partial' }
  | { readonly state: 'waiting'; readonly reason: 'NO_ACCOUNT' | 'NO_INSTRUMENT' | 'NO_CLOCK'; readonly detail: string }
  | { readonly state: 'refused'; readonly reason: Exclude<PrepRefusal, 'PARTIAL'> | 'PRECISION' | 'DIFFERS'; readonly detail: string }

const refused = (reason: Extract<PrepImport, { state: 'refused' }>['reason'], detail: string): PrepImport => ({ state: 'refused', reason, detail })

/**
 * The figures two runs of one day must share to be the same file — every column the file sets. The 09:30 close (UX-8
 * A4, 0068) only when both said one: the same day rewritten by an indicator that has learned to say it is the same
 * reading, and the run kept keeps no close (the first file stands); two closes that differ are two readings
 * (data-integrity-reviewer, UX-8 m2).
 */
const sameFigures = (a: PrepRunRow, b: Omit<PrepRunRow, 'id' | 'imported_at' | 'card_id'>, aLevels: readonly PrepLevelRow[], bLevels: readonly Omit<PrepLevelRow, 'run_id'>[]): boolean => {
  const columns = ['label', 'ratio_bp', 'move_atr_hundredths', 'atr5_scaled', 'atr1_scaled', 'm5_bars', 'computed_at_broker'] as const
  const levelKey = (level: Omit<PrepLevelRow, 'run_id'>): string => `${level.kind}:${String(level.price_scaled)}:${String(level.touches_48h)}`
  const keys = (levels: readonly Omit<PrepLevelRow, 'run_id'>[]): string => levels.map(levelKey).sort().join('|')
  const closes = a.close_last_scaled === null || b.close_last_scaled === null || a.close_last_scaled === b.close_last_scaled
  return columns.every((column) => a[column] === b[column]) && closes && keys(aLevels) === keys(bLevels)
}

export function importPrepFile(deps: PrepImportDeps, name: string, text: string): PrepImport {
  const read = parsePrepFile(name, text)
  if (!read.ok) return read.reason === 'PARTIAL' ? { state: 'partial' } : refused(read.reason, read.detail)
  const file = read.file
  const { db } = deps
  // One journal account per login (D-244); an archived one takes nothing.
  const account = accountBoundTo(db, file.login)
  if (account === null || account.archived_at !== null) return { state: 'waiting', reason: 'NO_ACCOUNT', detail: `no live account holds login ${String(file.login)}` }
  const instrument = definitionFor(listInstruments(db, account.id), file.symbol)
  if (instrument === null) return { state: 'waiting', reason: 'NO_INSTRUMENT', detail: `${file.symbol} is not an instrument of ${account.name}` }
  const scaled = scalePrep(file, instrument.price_scale)
  if (!scaled.ok) return refused('PRECISION', scaled.figure)

  const at = deps.now()
  const run: PrepRunRow = {
    id: deps.newId(), account_id: account.id, broker_day: file.broker_day, symbol: file.symbol, label: file.label, ratio_bp: file.ratio_bp,
    move_atr_hundredths: file.move_atr_hundredths, atr5_scaled: scaled.atr5_scaled, atr1_scaled: scaled.atr1_scaled, m5_bars: file.m5_bars,
    computed_at_broker: file.computed_at_broker, imported_at: nowIsoWithOffset(at), source: 'indicator', card_id: null,
    close_last_scaled: scaled.close_scaled, // UX-8 A4 (0068): the 09:30 close, when the indicator said it
  }
  const levels: PrepLevelRow[] = scaled.levels.map((level) => ({ run_id: run.id, ...level }))

  const kept = findPrepRun(db, account.id, file.broker_day, file.symbol)
  if (kept !== null) return sameFigures(kept, run, listPrepLevels(db, kept.id), levels) ? { state: 'same' } : refused('DIFFERS', `${file.broker_day} ${file.symbol}: the first file stands`)

  const today = headerCallDay(db, account, at)
  if (today === null) return { state: 'waiting', reason: 'NO_CLOCK', detail: `the broker clock of ${account.name} was never measured` }
  return db.transaction((): PrepImport => {
    if (!addPrepRun(db, run, levels)) return { state: 'same' }
    if (today !== file.broker_day) return { state: 'imported', run_id: run.id, card_id: null }
    const body = prepCardBody({
      run, levels, priceScale: instrument.price_scale, currency: account.currency,
      news: newsWindowsOf(newsDayOf(db, deps.calendar, account, file.broker_day)),
      account: prepAccountOf(deps.status(), account.id),
    })
    const input = CreateCardInputSchema.parse({ account_id: account.id, kind: CARD_KINDS.ANALYSIS.id, day: today, body, timeframe: 'M5', analysis_symbol: file.symbol })
    const card = createCardNow(db, input, nowIsoWithOffset(at), deps.now, deps.newId)
    linkPrepCard(db, run.id, card.id)
    return { state: 'imported', run_id: run.id, card_id: card.id }
  })()
}
