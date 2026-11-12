import path from 'node:path'

import type { TerminalReading } from '../../shared/schemas/terminal.ts'
import { within } from '../db/e2e-root.ts'
import { samePath } from './layout.ts'
import { terminalVerdict, type HealthAnswer } from './release-plan.ts'

/**
 * **What `scripts\move-data.ps1` decides before it stops anything** (item 00, D-973). Pure: every fact is gathered first
 * (`move-data-facts.ts`) and every refusal is a sentence here. A refusal stops nothing, copies nothing and renames nothing.
 *
 * The move takes his journal out of the development tree, where a `git clean -fdx` would delete it (DEPLOY-1's open M3),
 * to the checkouts' sibling `hamrah-data` — copied, never moved: the old folder is renamed `<name>.moved-<day>` and left
 * for him to delete.
 */
export interface MoveLayout {
  readonly devRoot: string
  readonly liveRoot: string
  /** Where his journal goes: the checkouts' sibling `hamrah-data`. */
  readonly target: string
  readonly journalPort: number
  /** His journal's port and the connector's — free after the stop, before anything is touched. */
  readonly stopPorts: readonly number[]
}

export interface MoveFacts {
  /** This folder holds a `live.json` of its own: it is the live checkout. The move runs from the development tree. */
  readonly runFromLive: boolean
  /** The live checkout's `live.json`: the folder it names (null when unreadable), and why `readLiveConfig` refuses it. */
  readonly liveConfig: { readonly named: string | null; readonly refused: string | null } | null
  readonly holder: { readonly held: false } | { readonly held: true; readonly health: HealthAnswer | null }
  readonly terminal: TerminalReading
  /** Bytes under the folder `live.json` names, or 0 when it cannot be read. */
  readonly sourceBytes: number
  /** Free bytes on the target's volume, or null when the volume cannot be asked. */
  readonly freeBytes: number | null
  /** Folders this move would create, already there: a move that stopped part way, or one already made. */
  readonly leftovers: readonly string[]
  /** `git check-ignore` of the renamed folder where the source sits: null when it is in no git work tree. */
  readonly ignored: boolean | null
  /** His local day (`localDay()`), the renamed folder's suffix. */
  readonly day: string
}

export interface MovePlan {
  readonly source: string
  readonly target: string
  /** The source, renamed — the copy is made from here, so nothing can write to the old path meanwhile. */
  readonly moved: string
  /** The copy while it is made and checked; renamed to `target` only once identical. */
  readonly copying: string
  readonly bytes: number
}

export type MoveDecision =
  | { readonly verdict: 'move'; readonly plan: MovePlan }
  | { readonly verdict: 'done'; readonly line: string }
  | { readonly verdict: 'refused'; readonly refusals: readonly string[] }

export const movedNameOf = (source: string, day: string): string => path.join(path.dirname(path.resolve(source)), `${path.basename(path.resolve(source))}.moved-${day}`)
export const copyingOf = (target: string): string => `${target}.copying`

const refused = (refusals: readonly string[]): MoveDecision => ({ verdict: 'refused', refusals })

/**
 * A move that stopped part way leaves exactly these behind; each sentence says the one rename that undoes it — the old
 * folder under any day's `.moved-` name (a window closed yesterday is found today too, review m3).
 */
function leftoverText(leftovers: readonly string[], source: string | null): string {
  const lines = [`a move never writes into a folder that is already there — found: ${leftovers.join(', ')}.`]
  const old = source === null ? undefined : leftovers.find((one) => path.basename(one).startsWith(`${path.basename(source)}.moved-`))
  if (old !== undefined && source !== null) {
    lines.push(`    If a move stopped part way, rename ${old} back to ${source} first: his journal refuses to start until it is.`)
  }
  lines.push('    A copy left beside it (hamrah-data or hamrah-data.copying) is not his journal until live.json names it: rename it to hamrah-data.failed-<anything>, and run the move again.')
  return lines.join('\n')
}

function holderRefusal(facts: MoveFacts, layout: MoveLayout, source: string): string | null {
  const port = String(layout.journalPort)
  if (!facts.holder.held) return `nothing listens on ${port}: start his journal first (install-startup.ps1 -Start) — the move reads what serves it before it stops anything.`
  const health = facts.holder.health
  const fromLive = typeof health?.code_root === 'string' && samePath(health.code_root, layout.liveRoot)
  const onSource = typeof health?.data_root === 'string' && samePath(health.data_root, source)
  return fromLive && onSource
    ? null
    : `the journal on ${port} serves ${health?.data_root ?? 'an unknown journal'} from ${health?.code_root ?? 'an unknown folder'}, not ${source} from ${layout.liveRoot} — not stopping it.`
}

export function decideMove(facts: MoveFacts, layout: MoveLayout): MoveDecision {
  if (facts.runFromLive) return refused([`run it from the development folder, not from the live checkout ${layout.devRoot}.`])
  const config = facts.liveConfig
  if (config === null) return refused([`${layout.liveRoot} has no live.json — the cut-over has not happened, so there is nothing to move from.`])
  const source = config.named === null ? null : path.resolve(config.named)
  if (source !== null && samePath(source, layout.target) && config.refused === null) {
    // A move killed between live.json and the start leaves both stopped (review m4): "done" says so.
    const down = facts.holder.held ? '' : `\n  Nothing listens on ${String(layout.journalPort)}: start both — powershell -ExecutionPolicy Bypass -File scripts\\install-startup.ps1 -Start`
    return { verdict: 'done', line: `move — already done: ${path.join(layout.liveRoot, 'live.json')} names ${layout.target}. Nothing was stopped or changed.${down}` }
  }
  const moved = source === null ? null : movedNameOf(source, facts.day)
  const refusals: string[] = []
  if (facts.leftovers.length > 0) refusals.push(leftoverText(facts.leftovers, source))
  if (config.refused !== null) refusals.push(config.refused)
  if (source === null || moved === null || config.refused !== null) return refused(refusals)

  if (within(layout.target, source) || within(source, layout.target)) refusals.push(`${layout.target} and ${source} hold one another — a copy into itself.`)
  const holder = holderRefusal(facts, layout, source)
  if (holder !== null) refusals.push(holder)
  if (facts.ignored === false) {
    refusals.push(`${moved} would not be ignored by git in ${path.dirname(source)}: \`pnpm verify\` hashes every file git does not ignore, and would write his journal into .git. Its .gitignore needs /data.moved-* (the commit that brought this command adds it).`)
  }
  if (facts.freeBytes !== null && facts.freeBytes < Math.ceil(facts.sourceBytes * 1.1)) {
    refusals.push(`the volume of ${layout.target} has ${String(facts.freeBytes)} bytes free; the copy needs ${String(facts.sourceBytes)} and a tenth more.`)
  }
  const terminal = terminalVerdict(facts.terminal, false, 'Move when flat.')
  if (terminal.refusal !== undefined) refusals.push(terminal.refusal)
  if (refusals.length > 0) return refused(refusals)
  return { verdict: 'move', plan: { source, target: path.resolve(layout.target), moved, copying: copyingOf(path.resolve(layout.target)), bytes: facts.sourceBytes } }
}
