import { execFile } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'

import { brokerClockFrom } from '../../shared/broker-clock.ts'
import type { TerminalReading } from '../../shared/schemas/terminal.ts'
import { terminalVerdict } from '../deploy/release-plan.ts'
import { createTerminalSource, DEFAULT_CONNECTOR_URL } from '../terminal/connector.ts'
import { createQuoteSource, type QuoteSource } from '../terminal/quote-source.ts'

/**
 * **The gate does not start beside his trading** (the owner's ruling of 2026-11-17, GATE-1; D-1011). Before `pnpm verify`
 * or `pnpm test:e2e` starts four shards on this machine it asks three things, and refuses — saying which — when:
 *
 * - **the laptop is on battery** (`Win32_Battery`: discharging) — a capped CPU starved his connector's reads on 11-16;
 * - **MetaTrader holds an open position or a pending order** — the connector's `/snapshot`, the read `release.ps1`
 *   makes (`terminalVerdict`); never an MT5 call of our own, the 2026-10-07 hazard;
 * - **it is 09:00–15:30 on the broker's clock** — MEASURED, never configured (`shared/broker-clock.ts`): XAUUSD's quote
 *   read until a re-read 1.5 s later has moved, for up to ~10 s.
 *
 * **What is not read is said, never refused** (his Q1): MetaTrader closed or the connector down means nothing of his is
 * being read, so neither check refuses; a quote that does not move in ~10 s is a closed market, so no hour is guarded.
 * Each such case is printed and kept in the run's record (`unchecked`). The battery always refuses.
 *
 * **`--owner-go` overrides the three** ("unless I say go"); the run prints what it overrode and records it (`owner_go`).
 * The port refusals (`preflight.ts`) are not these and no flag lifts them.
 */
export const OWNER_GO = '--owner-go'

/** His trading hours on the broker's clock, as minutes of its day: [09:00, 15:30). */
const GUARDED_FROM = 9 * 60
const GUARDED_UNTIL = 15 * 60 + 30
const CLOCK_SYMBOL = 'XAUUSD'
const REREAD_MS = 1_500
const CLOCK_BUDGET_MS = 10_000

export type Power =
  | { readonly state: 'ac' }
  | { readonly state: 'battery'; readonly percent: number | null }
  | { readonly state: 'unknown'; readonly detail: string }

export type BrokerTime =
  | { readonly state: 'measured'; readonly broker_unix: number }
  | { readonly state: 'closed' }
  | { readonly state: 'unread'; readonly why: string }
  | { readonly state: 'unmeasurable'; readonly detail: string }

export interface GateFacts {
  readonly power: Power
  readonly terminal: TerminalReading
  readonly clock: BrokerTime
}

export interface GateVerdict {
  /** What stops the run, each in one sentence — what `--owner-go` overrides. */
  readonly refusals: readonly string[]
  /** What could not be checked, and why — said, recorded, never a refusal (his Q1). */
  readonly unchecked: readonly string[]
}

const hhmm = (minutes: number): string => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

/** Pure: the three answers, as refusals and as what went unchecked. */
export function gateVerdict(facts: GateFacts): GateVerdict {
  const refusals: string[] = []
  const unchecked: string[] = []

  if (facts.power.state === 'battery') refusals.push(`the laptop is on battery${facts.power.percent === null ? '' : ` (${String(facts.power.percent)} %)`} — plug it in`)
  if (facts.power.state === 'unknown') refusals.push(`it cannot tell whether the laptop is on battery (${facts.power.detail})`)

  if (facts.terminal.state === 'absent') {
    unchecked.push(facts.terminal.reason === 'connector'
      ? 'positions and orders: the connector does not answer, so nothing of his is being read'
      : 'positions and orders: MetaTrader is not open or not logged in, so nothing of his is being read')
  } else {
    const said = terminalVerdict(facts.terminal, false, 'Run when flat, or pass --owner-go.')
    if (said.refusal !== undefined) refusals.push(said.refusal)
  }

  if (facts.clock.state === 'measured') {
    const minute = Math.floor((((facts.clock.broker_unix % 86_400) + 86_400) % 86_400) / 60)
    if (minute >= GUARDED_FROM && minute < GUARDED_UNTIL) refusals.push(`it is ${hhmm(minute)} on the broker's clock — inside his trading hours, ${hhmm(GUARDED_FROM)}–${hhmm(GUARDED_UNTIL)}`)
  } else if (facts.clock.state === 'closed') {
    unchecked.push(`the broker's clock: ${CLOCK_SYMBOL}'s quote did not move in ${String(CLOCK_BUDGET_MS / 1_000)} s — a closed market, no hour guarded`)
  } else if (facts.clock.state === 'unread') {
    unchecked.push(`the broker's clock: not measured — ${facts.clock.why}`)
  } else {
    refusals.push(`it cannot tell the broker's time (${facts.clock.detail})`)
  }
  return { refusals, unchecked }
}

/** `Win32_Battery`'s `BatteryStatus` and charge, as PowerShell prints them; none at all is a machine with no battery. */
export function powerOf(output: string): Power {
  const [status = '', percent = ''] = output.trim().split(/\s+/)
  if (status === '') return { state: 'ac' }
  const code = Number(status)
  if (!Number.isInteger(code)) return { state: 'unknown', detail: `BatteryStatus read as "${status}"` }
  // 1 discharging, 4 low, 5 critical: on its own power. 2 on AC, 3 full, 6–9 charging, 11 partly charged: plugged in.
  if (code === 1 || code === 4 || code === 5) return { state: 'battery', percent: Number.isInteger(Number(percent)) && percent !== '' ? Number(percent) : null }
  return { state: 'ac' }
}

function readPower(): Promise<Power> {
  const command = '$b = Get-CimInstance Win32_Battery | Select-Object -First 1; if ($b) { "$($b.BatteryStatus) $($b.EstimatedChargeRemaining)" }'
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], { timeout: 15_000, windowsHide: true }, (cause, stdout) => {
      resolve(cause === null ? powerOf(stdout) : { state: 'unknown', detail: cause.message.split('\n')[0] ?? 'PowerShell failed' })
    })
  })
}

/**
 * **The broker's clock, measured from two reads of one quote** — the guard's own checks (`brokerClockFrom`) on a pair
 * whose re-read has moved, tried for up to `budgetMs` so one quiet moment is not a closed market (his Q1).
 */
export async function readBrokerTime(
  quotes: QuoteSource, now: () => number = Date.now, wait: (ms: number) => Promise<unknown> = (ms) => sleep(ms), budgetMs = CLOCK_BUDGET_MS,
): Promise<BrokerTime> {
  const started = now()
  const read = async () => ({ reading: await quotes.readQuote(CLOCK_SYMBOL), host_unix_ms: now() })
  let first = await read()
  for (;;) {
    if (first.reading.state === 'absent') return { state: 'unread', why: first.reading.reason === 'connector' ? 'the connector does not answer' : first.reading.reason === 'terminal' ? 'MetaTrader is not open or not logged in' : 'the connector has no quote route' }
    if (first.reading.state === 'unreadable') return { state: 'unmeasurable', detail: `the quote could not be read: ${first.reading.detail}` }
    await wait(REREAD_MS)
    const again = await read()
    if (again.reading.state !== 'present') { first = again; continue }
    const sample = (quote_time: number, host_unix_ms: number) => ({ symbol: CLOCK_SYMBOL, quote_time, host_unix_ms })
    const clock = brokerClockFrom({ samples: [sample(first.reading.quote.quote_time, first.host_unix_ms)], recheck: sample(again.reading.quote.quote_time, again.host_unix_ms) })
    if (clock.state === 'measured') return { state: 'measured', broker_unix: Math.floor(again.host_unix_ms / 1_000) + clock.offset_minutes * 60 }
    if (clock.reason !== 'quote-not-advancing') return { state: 'unmeasurable', detail: clock.detail }
    if (now() - started >= budgetMs) return { state: 'closed' }
    first = again
  }
}

/** What the gate prints, and what the run records: refused (unless he said go), overridden, or clear — and what went unread. */
export interface GateCheck {
  readonly refused: boolean
  readonly lines: readonly string[]
  readonly owner_go: readonly string[]
  readonly unchecked: readonly string[]
}

export function gateCheckOf(verdict: GateVerdict, ownerGo: boolean): GateCheck {
  const refused = verdict.refusals.length > 0 && !ownerGo
  const lines = [
    ...verdict.refusals.map((refusal) => `  ${ownerGo ? 'OVERRIDDEN by --owner-go' : 'REFUSING'}: ${refusal}`),
    ...verdict.unchecked.map((line) => `  not checked: ${line}`),
  ]
  if (lines.length === 0) lines.push('  on AC, flat, outside his trading hours — the gate may run')
  return { refused, lines, owner_go: ownerGo ? verdict.refusals : [], unchecked: verdict.unchecked }
}

/** The three reads, against his real power and connector — only from `verify.ts` and `e2e-shards.ts`, never a test. */
export async function checkGate(ownerGo: boolean): Promise<GateCheck> {
  const [power, terminal, clock] = await Promise.all([
    readPower(), createTerminalSource(DEFAULT_CONNECTOR_URL).read(), readBrokerTime(createQuoteSource(DEFAULT_CONNECTOR_URL)),
  ])
  return gateCheckOf(gateVerdict({ power, terminal, clock }), ownerGo)
}

/** `--owner-go`, said once; every other argument the caller's own. */
export function ownerGoFrom(argv: readonly string[]): { readonly ownerGo: boolean; readonly rest: readonly string[] } {
  return { ownerGo: argv.includes(OWNER_GO), rest: argv.filter((argument) => argument !== OWNER_GO) }
}
