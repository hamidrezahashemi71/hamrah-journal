import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { z } from 'zod'

import { LocalDaySchema } from '../../shared/schemas/primitives.ts'
import { realOf, within } from '../db/e2e-root.ts'
import { DEFAULT_DATA_ROOT, servedJournalRootsHere } from '../db/paths.ts'
import { JOURNAL_SERVER_PORT } from '../http/listen.ts'
import { REAL_CONNECTOR_PORT, simRefusals } from './instance.ts'

/**
 * **What `pnpm sim` starts, from one file in the simulator's own folder** (SIM-1, D-739): `<SIM root>/sim.json`.
 *
 * The root is `C:\Forex Trading\hamrah-sim` — beside the repository, as `journal-exports` is (owner's answer to the
 * SIM-1 plan, 2026-10-23) — or `HAMRAH_SIM_ROOT`. Everything SIM writes is under it: the journal (`journal/`), the fake
 * recorder's and the executor's folders (`mt5/`, `mt5/exec/`), the replay's config. Its ports are its own: the journal
 * on 8790, the replay on 18823 — neither his journal's 8787 nor his connector's 18813, nor any e2e shard's.
 *
 * The SIM account's login and the broker's names are placeholders (C2): nothing of his broker is written here.
 */
export const SIM_JOURNAL_PORT = 8790
export const SIM_REPLAY_PORT = 18823
export const DEFAULT_SIM_ROOT = fileURLToPath(new URL('../../../hamrah-sim', import.meta.url))

const SymbolSpecSchema = z.strictObject({
  name: z.string().regex(/^[A-Z0-9]{3,12}$/), digits: z.int().min(0).max(8),
  value_per_unit_minor: z.int().positive(), contract_value_per_unit_minor: z.int().positive(),
  lot_step: z.int().positive(), min_lot: z.int().positive(), max_lot: z.int().positive(),
  currency_profit: z.string().length(3), tick_value_symmetric: z.boolean(),
})

/** `executor/README.md`'s defaults: 0.20 lot, 1.00 % of equity to the stop, two pending orders. */
export const EA_DEFAULT_LIMITS = { max_lots_hundredths: 20, max_risk_bp: 100, max_pendings: 2 } as const
const ExecutorLimitsSchema = z.strictObject({
  max_lots_hundredths: z.int().nonnegative(), max_risk_bp: z.int().nonnegative(), max_pendings: z.int().nonnegative(),
})

export const SimLaunchConfigSchema = z.strictObject({
  v: z.literal(1),
  /** A MetaTrader M1 export (SIM-B1). */
  bars: z.string().min(1),
  /** The day the replay starts on, paused at its 01:00 (SIM-K3). */
  day: LocalDaySchema,
  /** The broker's offset from UTC that day, in minutes: FeneFX is +180 in summer, +120 in winter (D-733). */
  broker_offset_minutes: z.int().min(-14 * 60).max(14 * 60),
  /** Points, for a bar file without a spread column (SIM-B4). */
  spread_points_fallback: z.int().nonnegative(),
  account: z.strictObject({
    number: z.int().positive(), server: z.string().min(1), company: z.string().min(1), currency: z.string().length(3), balance_minor: z.int().positive(),
  }),
  symbol: SymbolSpecSchema,
  ports: z.strictObject({ journal: z.int().min(1024).max(65_535), replay: z.int().min(1024).max(65_535) }),
  /** Points every simulated fill and exit is moved against him (SIM-F6, SIM-2). Absent in a SIM-1 file: 0. */
  slippage_points: z.int().nonnegative().default(0),
  /** His EA's MaxLots / MaxRiskPct / MaxPendings, as the simulator's integers (SIM-2). Absent: the EA's own defaults. */
  executor: ExecutorLimitsSchema.default(EA_DEFAULT_LIMITS),
  /** The day starts with its dates hidden (SIM-K3) — «روز تصادفی با تاریخ پنهان», SIM-3. Absent in an older file: shown. */
  hide_dates: z.boolean().default(false),
})
export type SimLaunchConfig = z.infer<typeof SimLaunchConfigSchema>

/** His FeneFX export of 2026, where it is on his machine; the file is his to change. */
const DEFAULT_BARS = fileURLToPath(new URL('../../../sp2l_v2_mini/XAUUSD_M1_2026.csv', import.meta.url))

/** The first `sim.json`: a day his 2026 export holds, gold as the journal defines it, a $10,000.00 practice account. */
export const DEFAULT_SIM_CONFIG: SimLaunchConfig = {
  v: 1,
  bars: DEFAULT_BARS,
  day: '2026-10-21',
  broker_offset_minutes: 180,
  spread_points_fallback: 20,
  account: { number: 10_000_001, server: 'SIM-Server', company: 'SIM Broker', currency: 'USD', balance_minor: 1_000_000 },
  symbol: {
    name: 'XAUUSD', digits: 2, value_per_unit_minor: 10_000, contract_value_per_unit_minor: 10_000,
    lot_step: 1, min_lot: 1, max_lot: 10_000, currency_profit: 'USD', tick_value_symmetric: true,
  },
  ports: { journal: SIM_JOURNAL_PORT, replay: SIM_REPLAY_PORT },
  slippage_points: 0,
  executor: EA_DEFAULT_LIMITS,
  hide_dates: false,
}

export interface SimLayout {
  readonly root: string
  /** The SIM journal's own executor token, which the replay's double of the EA reads for BAD_TOKEN (SIM-2). */
  readonly tokenFile: string
  readonly config: string
  readonly replayConfig: string
  readonly journal: string
  readonly recorder: string
  readonly exec: string
}

export function simLayout(root: string): SimLayout {
  return {
    root,
    config: path.join(root, 'sim.json'),
    replayConfig: path.join(root, 'sim-replay.json'),
    journal: path.join(root, 'journal'),
    recorder: path.join(root, 'mt5'),
    exec: path.join(root, 'mt5', 'exec'),
    tokenFile: path.join(root, 'journal', 'secrets', 'executor.json'),
  }
}

/** The config, or the default written in its place on the first run — `created` says which. Refused when unreadable. */
export function readSimConfig(layout: SimLayout): { config: SimLaunchConfig; created: boolean } {
  if (!fs.existsSync(layout.config)) {
    fs.mkdirSync(layout.root, { recursive: true })
    fs.writeFileSync(layout.config, `${JSON.stringify(DEFAULT_SIM_CONFIG, null, 2)}\n`)
    return { config: DEFAULT_SIM_CONFIG, created: true }
  }
  const parsed = SimLaunchConfigSchema.safeParse(JSON.parse(fs.readFileSync(layout.config, 'utf8')))
  if (!parsed.success) throw new Error(`${layout.config} is not a SIM config: ${parsed.error.message}`)
  return { config: parsed.data, created: false }
}

/** The replay's own config (`main.py`'s `--config`): the launch config without its ports. */
export function replayConfigOf(config: SimLaunchConfig): Record<string, unknown> {
  return {
    v: config.v, bars: config.bars, day: config.day, broker_offset_minutes: config.broker_offset_minutes,
    spread_points_fallback: config.spread_points_fallback, account: config.account, symbol: config.symbol,
    slippage_points: config.slippage_points, executor: config.executor, hide_dates: config.hide_dates,
  }
}

/** The SIM journal's environment: every path its own, so `simRefusals` lets it start. */
export function simJournalEnv(layout: SimLayout, config: SimLaunchConfig): NodeJS.ProcessEnv {
  return {
    HAMRAH_INSTANCE: 'SIM',
    HAMRAH_DATA_ROOT: layout.journal,
    PORT: String(config.ports.journal),
    HAMRAH_CONNECTOR_URL: `http://127.0.0.1:${String(config.ports.replay)}`,
    HAMRAH_RECORDER_FOLDER: layout.recorder,
    HAMRAH_EXEC_FOLDER: layout.exec,
  }
}

/**
 * **What `pnpm sim` refuses before it writes a file or starts the replay** (data-integrity-reviewer, SIM-1): a SIM root
 * inside his `data/` (checked before `sim.json` is even read, so nothing is written there), a journal that
 * `simRefusals` would refuse, and a replay port that is his journal's or his connector's, or the SIM journal's own.
 */
export function rootRefusals(root: string, workDataRoot: string = DEFAULT_DATA_ROOT, served: readonly string[] = servedJournalRootsHere()): string[] {
  // His journal is this checkout's default root and — from the development tree — what hamrah-live serves (D-973).
  const his = [workDataRoot, ...served].find((journal) => within(root, journal) || within(realOf(root), realOf(journal)))
  return his === undefined ? [] : [`the SIM root ${root} is inside his journal's ${his}; SIM keeps its own folder (SIM-D2)`]
}

export function launchRefusals(layout: SimLayout, config: SimLaunchConfig, env: NodeJS.ProcessEnv, workDataRoot: string = DEFAULT_DATA_ROOT, served: readonly string[] = servedJournalRootsHere()): string[] {
  const replay = config.ports.replay
  return [
    ...simRefusals({ ...env, ...simJournalEnv(layout, config) }, config.ports.journal, layout.journal, workDataRoot, served),
    ...([JOURNAL_SERVER_PORT, REAL_CONNECTOR_PORT, config.ports.journal].includes(replay)
      ? [`the replay's port ${String(replay)} is his journal's, his connector's or the SIM journal's own; it takes its own (SIM-D5)`]
      : []),
  ]
}
