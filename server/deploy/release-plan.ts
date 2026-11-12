import { lotsTextOf } from '../../shared/executor/protocol.ts'
import type { TerminalReading } from '../../shared/schemas/terminal.ts'
import type { VerifyRecord } from '../dev/verify-history.ts'
import { samePath } from './layout.ts'

/**
 * **What `scripts\release.ps1` decides, before it stops anything** (DEPLOY-1, D-971). Pure: every fact is gathered
 * first (`facts.ts`), and every refusal is a sentence here, tested branch by branch. A refusal stops nothing, checks out
 * nothing and migrates nothing — the release is all-or-nothing up to the moment it stops his journal.
 */

/** What `/api/health` answered on his journal's port; any field may be absent on a journal older than DEPLOY-1. */
export interface HealthAnswer {
  readonly code_root?: string | null
  readonly data_root?: string
  readonly commit?: string | null
}

export type LiveState =
  | { readonly state: 'absent' }
  | {
      readonly state: 'present'
      /** A worktree of the development tree's own repository. */
      readonly worktreeOfDev: boolean
      /** `git status --porcelain` lines: anything tracked or untracked that a release did not put there. */
      readonly dirty: readonly string[]
      readonly head: string | null
      /** `live.json`'s data root — null before a first release finished (the setup is resumed). */
      readonly liveConfigRoot: string | null
    }

export interface ReleaseFacts {
  readonly commitish: string
  readonly target: { readonly sha: string; readonly tree: string } | null
  readonly records: readonly VerifyRecord[]
  /** His journal's `schema_migrations`, or null when there is no `hamrah.db`. */
  readonly applied: readonly string[] | null
  /** The `.sql` files in the target commit's `server/db/migrations`. */
  readonly targetMigrations: readonly string[]
  /** The target holds `server/db/live-config.ts` — its code reads `live.json`. An older commit would open `hamrah-live\data`. */
  readonly targetReadsLiveJson: boolean
  /** The simulator's journal's `schema_migrations`, or null when it has none. */
  readonly simApplied: readonly string[] | null
  readonly terminal: TerminalReading
  readonly allowOpen: boolean
  readonly holder: { readonly held: false } | { readonly held: true; readonly health: HealthAnswer | null }
  readonly live: LiveState
  /** Paths changed from the live checkout's HEAD to the target, or null when there is no HEAD to compare. */
  readonly changedSinceHead: readonly string[] | null
  readonly installed: boolean
  /** `released.json`: a release has come up healthy from the live checkout — so the startup shortcuts point at it. */
  readonly released: boolean
  /** Paths changed from the built client's commit to the target, or null when there is no build to compare. */
  readonly changedSinceBuild: readonly string[] | null
}

export interface ReleasePlan {
  readonly sha: string
  readonly gatedAt: string
  /** No `live.json` yet: the setup runs while his journal still runs, and the start re-points the shortcuts. */
  readonly first: boolean
  /** No folder at all: `git worktree add`. */
  readonly create: boolean
  /**
   * Start with the full `install-startup.ps1` — both shortcuts re-pointed at the live checkout — until a release has come
   * up healthy from it once (data-integrity-reviewer N2): a first release that failed after its setup, run again, would
   * otherwise only `-Start`, report done, and leave the shortcuts on the development tree, which refuses his journal.
   */
  readonly repoint: boolean
  readonly from: string | null
  readonly pending: readonly string[]
  /** The SIM journal's pending migrations, or null when there is no SIM journal. */
  readonly simPending: readonly string[] | null
  readonly install: boolean
  readonly build: boolean
  readonly notes: readonly string[]
}

export type ReleaseDecision = { readonly ok: true; readonly plan: ReleasePlan } | { readonly ok: false; readonly refusals: readonly string[] }

export interface PlanPaths {
  readonly devRoot: string
  readonly liveRoot: string
  readonly dataRoot: string
  readonly journalPort: number
}

/**
 * **Paths whose change never reaches the built client** — a change only here needs no `pnpm build`. A deny-list, so
 * anything new is rebuilt by default; `server/build-id.ts` is the one server file `vite.config.ts` imports.
 */
const NOT_THE_CLIENT = ['server/', 'connector/', 'executor/', 'indicator/', 'recorder/', 'sim/', 'e2e/', 'docs/', 'scripts/', '.claude/']

export function touchesClient(file: string): boolean {
  if (file === 'server/build-id.ts') return true
  if (!file.includes('/') && file.endsWith('.md')) return false
  return !NOT_THE_CLIENT.some((prefix) => file.startsWith(prefix))
}

export function needsInstall(installed: boolean, changedSinceHead: readonly string[] | null): boolean {
  return !installed || changedSinceHead === null || changedSinceHead.some((file) => file === 'package.json' || file === 'pnpm-lock.yaml')
}

export function needsBuild(changedSinceBuild: readonly string[] | null): boolean {
  return changedSinceBuild === null || changedSinceBuild.some(touchesClient)
}

const short = (sha: string | null | undefined): string => (sha ?? 'unknown').slice(0, 8)

function gateRefusal(tree: string, records: readonly VerifyRecord[]): { refusal: string } | { at: string } {
  const green = records.filter((record) => record.tree === tree && record.ready)
  const last = green.at(-1)
  if (last !== undefined) return { at: last.at }
  const recent = records.slice(-3).map((record) => `      ${record.at}  tree ${short(record.tree)}  ${record.ready ? 'green' : 'red'}`)
  return {
    refusal: [
      `its full gate is not recorded green: no \`pnpm verify\` run passed on its tree ${short(tree)}${records.some((record) => record.tree === tree) ? ' (it ran, and was red)' : ''}.`,
      '    A commit is releasable when `pnpm verify` ended "ready to commit: yes" on exactly the tree it holds.',
      ...(recent.length > 0 ? ['    The last runs recorded:', ...recent] : ['    No run is recorded at all.']),
    ].join('\n'),
  }
}

/**
 * Whether MetaTrader stops the release: any position, any pending order, or no way to tell — unless he says go. Shared
 * with `move-data.ps1` (D-973), which has no override: `remedy` is the caller's own way out, said in its refusal.
 */
export function terminalVerdict(reading: TerminalReading, allowOpen: boolean, remedy = 'Release when flat, or pass -AllowOpenPositions.'): { refusal?: string; note?: string } {
  let seen: string
  if (reading.state === 'present') {
    const { positions, orders } = reading.snapshot
    if (positions.length === 0 && orders.length === 0) return {}
    const lines = [
      ...positions.map((p) => `${p.ticket} ${p.symbol} ${p.direction} ${lotsTextOf(p.volume_lots_hundredths)} lot`),
      ...orders.map((o) => `${o.ticket} ${o.symbol} ${o.pending_type} ${lotsTextOf(o.volume_lots_hundredths)} lot`),
    ]
    seen = `MetaTrader shows ${String(positions.length)} open position(s) and ${String(orders.length)} pending order(s) on ${String(reading.snapshot.account.number)}: ${lines.join('; ')}`
  } else if (reading.state === 'absent') {
    seen = reading.reason === 'connector'
      ? 'the connector does not answer, so nothing says whether a position or an order is open'
      : 'MetaTrader is not open or not logged in, so nothing says whether a position or an order is open'
  } else {
    seen = `the connector's answer could not be read (${reading.detail}), so nothing says whether a position or an order is open`
  }
  if (allowOpen) return { note: `${seen} — going ahead, as -AllowOpenPositions says.` }
  return { refusal: `${seen}.\n    While his journal is stopped nothing watches them. ${remedy}` }
}

function holderRefusal(facts: ReleaseFacts, paths: PlanPaths, first: boolean): string | null {
  if (!facts.holder.held) return null
  const port = String(paths.journalPort)
  const health = facts.holder.health
  if (health === null) return `something holds ${port} and does not answer /api/health as his journal does — not stopping it.`
  if (!first) {
    return typeof health.code_root === 'string' && samePath(health.code_root, paths.liveRoot)
      ? null
      : `the journal on ${port} runs from ${health.code_root ?? 'an unknown folder'}, not ${paths.liveRoot} — not stopping it.`
  }
  // The first release stops his journal where it runs today: the development tree, on his data root.
  const ours = typeof health.data_root === 'string' && samePath(health.data_root, paths.dataRoot)
  const fromKnown = health.code_root === undefined || health.code_root === null || samePath(health.code_root, paths.devRoot) || samePath(health.code_root, paths.liveRoot)
  return ours && fromKnown ? null : `the journal on ${port} serves ${health.data_root ?? 'an unknown journal'} from ${health.code_root ?? 'an unknown folder'}, not his — not stopping it.`
}

function liveRefusals(live: LiveState, paths: PlanPaths): string[] {
  if (live.state === 'absent') return []
  const found: string[] = []
  if (!live.worktreeOfDev) found.push(`${paths.liveRoot} exists and is not a worktree of ${paths.devRoot}.`)
  if (live.dirty.length > 0) {
    found.push(`${paths.liveRoot} has changes no release made (a session never writes there):\n${live.dirty.map((line) => `      ${line}`).join('\n')}`)
  }
  if (live.liveConfigRoot !== null && !samePath(live.liveConfigRoot, paths.dataRoot)) {
    found.push(`${paths.liveRoot}\\live.json names ${live.liveConfigRoot}, not his journal ${paths.dataRoot}.`)
  }
  return found
}

/**
 * **A journal holding a migration the target does not have** — by name, not only by number: the target's whole folder is
 * known (`git ls-tree`), so a renumbered file that never shipped is caught too (data-integrity-reviewer S1).
 */
function missingFrom(applied: readonly string[] | null, files: readonly string[]): string[] {
  return (applied ?? []).filter((version) => !files.includes(version))
}

function aheadText(which: string, missing: readonly string[], files: readonly string[], sha: string, backups: string): string {
  const newest = [...files].sort().at(-1) ?? ''
  const newer = missing.filter((version) => version > newest)
  const older = missing.filter((version) => version <= newest)
  const lines = [`${which} holds ${missing.join(', ')}, which ${short(sha)} does not have — its code would run on a schema it does not know.`]
  if (newer.length > 0) {
    lines.push(`    ${newer.join(', ')}: newer than ${short(sha)} — a rollback. Put back the image taken before ${newer.length === 1 ? 'it' : 'them'} first (${backups}\\pre-migration-${newer[0]?.slice(0, 4) ?? ''}-…; scripts\\README.md, "Going back").`)
  }
  if (older.length > 0) {
    // Not a rollback (data-integrity-reviewer m-c): a file renamed or removed after it ran. An image would drop months.
    lines.push(`    ${older.join(', ')}: older than ${short(sha)}'s newest — a migration file renamed or removed after it was applied. Do NOT put an image back for this; stop here and find out which file it was.`)
  }
  return lines.join('\n')
}

export function decideRelease(facts: ReleaseFacts, paths: PlanPaths): ReleaseDecision {
  if (facts.target === null) return { ok: false, refusals: [`${facts.commitish} is not a commit in ${paths.devRoot}.`] }
  const { sha, tree } = facts.target
  const first = facts.live.state === 'absent' || facts.live.liveConfigRoot === null
  const refusals: string[] = []
  const notes: string[] = []

  const gate = gateRefusal(tree, facts.records)
  if ('refusal' in gate) refusals.push(gate.refusal)
  if (facts.applied === null) refusals.push(`there is no journal at ${paths.dataRoot} — a release upgrades his journal, it never creates one.`)
  if (!facts.targetReadsLiveJson) {
    refusals.push(`${short(sha)} is older than DEPLOY-1: its code does not read live.json, so from hamrah-live it would create an empty journal there.\n` +
      '    To run the arrangement before DEPLOY-1, follow scripts\\README.md, "Going back" — it is never a release.')
  }
  if (facts.targetMigrations.length === 0) refusals.push(`${short(sha)} holds no server/db/migrations — not a commit of his journal.`)
  const missing = missingFrom(facts.applied, facts.targetMigrations)
  if (missing.length > 0) refusals.push(aheadText('his journal', missing, facts.targetMigrations, sha, 'backups'))
  const holder = holderRefusal(facts, paths, first)
  if (holder !== null) refusals.push(holder)
  // The practice journal never holds his up (data-integrity-reviewer m5): it is said, left alone, and refuses its own start.
  const simMissing = missingFrom(facts.simApplied, facts.targetMigrations)
  if (simMissing.length > 0) notes.push(`${aheadText('the simulator journal', simMissing, facts.targetMigrations, sha, '<SIM root>\\journal\\backups')} It is left as it is; the simulator refuses to start until then.`)
  refusals.push(...liveRefusals(facts.live, paths))
  const terminal = terminalVerdict(facts.terminal, facts.allowOpen)
  if (terminal.refusal !== undefined) refusals.push(terminal.refusal)
  if (terminal.note !== undefined) notes.push(terminal.note)

  if (refusals.length > 0 || !('at' in gate)) return { ok: false, refusals }
  const pendingOf = (applied: readonly string[]): string[] => facts.targetMigrations.filter((file) => !applied.includes(file))
  return {
    ok: true,
    plan: {
      sha,
      gatedAt: gate.at,
      first,
      create: facts.live.state === 'absent',
      repoint: first || !facts.released,
      from: facts.live.state === 'present' ? facts.live.head : null,
      pending: pendingOf(facts.applied ?? []),
      simPending: facts.simApplied === null || simMissing.length > 0 ? null : pendingOf(facts.simApplied),
      install: needsInstall(facts.installed, facts.changedSinceHead),
      build: needsBuild(facts.changedSinceBuild),
      notes,
    },
  }
}
