import { hc } from 'hono/client'

import type { TerminalAppType } from '../../../server/http/terminal.ts'
import type { SignalAppType } from '../../../server/signals/routes.ts'
import type { BarsRangeAnswer } from '../../../shared/schemas/bars-range.ts'
import type { SignalsDayView, SignalsRangeView } from '../../../shared/schemas/signal.ts'
import type { SignalTable, SignalTableFilters } from '../../../shared/schemas/signal-table.ts'
import type { CsvAnswer } from '../../../shared/schemas/stats.ts'
import type { VoiceSettings } from '../../../shared/schemas/voice-settings.ts'
import type { LiveAppType } from '../../../server/http/live-routes.ts'
import { announced } from '../../app/dayChanged.ts'
import { useResource, unwrap, type Resource } from '../../app/useResource.ts'

/**
 * SIG-A's shadow signals (D-856) — a read only: nothing on the page can make, change or send a signal. Read again on
 * every change the day bus announces, which the live status's `signals_at` raises when the pass keeps one (S4).
 *
 * **Read by the day, not by the box**: `DaySideColumn` holds it at every width, so the side column asks for nothing of
 * its own when it is drawn (`position-feed.spec.ts`, "the same requests with the box as without"). Every day since SIG-HIST-1.
 */
const signals = hc<SignalAppType>('/api/signals')

export async function readSignals(accountId: string, day: string, signal: AbortSignal): Promise<SignalsDayView> {
  return unwrap<SignalsDayView>(await signals.accounts[':id'].days[':day'].$get({ param: { id: accountId, day } }, { init: { signal } }))
}

/** «آمار»'s section (D-1076): the range's signals with their lines — a read, re-read when the range or a pass moves. */
export async function readSignalRange(accountId: string, from: string, to: string, abort: AbortSignal): Promise<SignalsRangeView> {
  return unwrap<SignalsRangeView>(await signals.accounts[':id'].history.$get({ param: { id: accountId }, query: { from, to } }, { init: { signal: abort } }))
}

/** «آمار»'s table (D-1078): the range by structure under the filters — a read, re-read whenever a filter moves. */
export async function readSignalTable(accountId: string, from: string, to: string, filters: SignalTableFilters, abort: AbortSignal): Promise<SignalTable> {
  const { side, structure, hour, action } = filters
  const query = { from, to, ...(side === undefined ? {} : { side }), ...(structure === undefined ? {} : { structure }), ...(hour === undefined ? {} : { hour: String(hour) }), ...(action === undefined ? {} : { action }) }
  return unwrap<SignalTable>(await signals.accounts[':id'].table.$get({ param: { id: accountId }, query }, { init: { signal: abort } }))
}

/** «ذخیرهٔ CSV» of the range: written to a folder he picks, outside the journal — the day is unchanged. */
export async function saveShadowCsv(accountId: string, from: string, to: string): Promise<CsvAnswer> {
  return unwrap<CsvAnswer>(await signals.accounts[':id'].csv.$post({ param: { id: accountId }, json: { from, to } }))
}

const live = hc<LiveAppType>('/api/live')

/**
 * **The box's speaker** (DESK-NOTIFY-1 part A, D-1136): his `signal_notice` on or off — the account's voices' one write, said on
 * the write bus, so the day's view reads it again. Answers the account's voices as stored.
 */
export async function setSignalNotice(accountId: string, on: boolean): Promise<VoiceSettings> {
  return announced(unwrap<VoiceSettings>(await live.accounts[':id'].voices.$put({ param: { id: accountId }, json: { voice: 'signal_notice', on } })))
}

const terminal = hc<TerminalAppType>('/api/terminal')

/** Item 29's line (D-1077): the symbol's M1 high and low over broker minutes `[from, to]` — the core read, written nowhere. */
export async function readBarsRange(accountId: string, symbol: string, from: number, to: number): Promise<BarsRangeAnswer> {
  return unwrap<BarsRangeAnswer>(await terminal.range[':symbol'].$get({ param: { symbol }, query: { account: accountId, from: String(from), to: String(to) } }))
}

export function useSignals(accountId: string, day: string, live: boolean): Resource<SignalsDayView | null> {
  return useResource((signal) => (live ? readSignals(accountId, day, signal) : Promise.resolve(null)), [accountId, day, live ? 1 : 0], { refetch: 'on-day-change' })
}
