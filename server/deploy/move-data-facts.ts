import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

import { localDay } from '../../shared/time.ts'
import type { TerminalReading } from '../../shared/schemas/terminal.ts'
import { LIVE_CONFIG_FILE, readLiveConfig } from '../db/live-config.ts'
import { patientHealth, portHeld } from './facts.ts'
import { bytesUnder } from './move-data-files.ts'
import { copyingOf, movedNameOf, type MoveFacts, type MoveLayout } from './move-data-plan.ts'

/**
 * **Everything the move decides from, read before anything is touched** (item 00, D-973). Reads only: the live checkout's
 * `live.json`, his journal's health and port, git's ignore rules, the volume's free space, file sizes, and MetaTrader's
 * reading (handed in — the real connector from his command, a stub from the rehearsal).
 */
export interface MoveFactDeps {
  readonly terminal: () => Promise<TerminalReading>
  readonly now: Date
}

/** The folder a `live.json` names, as written — read even when `readLiveConfig` refuses it, so a leftover can be named. */
function namedIn(text: string): string | null {
  try {
    const named = (JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text) as { data_root?: unknown }).data_root
    return typeof named === 'string' ? named : null
  } catch {
    return null
  }
}

/** true: git ignores `relative` under `folder`; false: it would hash it; null: `folder` is in no git work tree. */
export function gitIgnores(folder: string, relative: string): boolean | null {
  const git = (args: readonly string[]): boolean => {
    try {
      execFileSync('git', [...args], { cwd: folder, stdio: 'ignore', windowsHide: true })
      return true
    } catch {
      return false
    }
  }
  if (!git(['rev-parse', '--is-inside-work-tree'])) return null
  return git(['check-ignore', '-q', '--', relative])
}

function freeBytesOf(folder: string): number | null {
  try {
    const stats = fs.statfsSync(folder)
    return stats.bavail * stats.bsize
  } catch {
    return null
  }
}

export async function gatherMoveFacts(layout: MoveLayout, deps: MoveFactDeps): Promise<MoveFacts> {
  const liveFile = path.join(layout.liveRoot, LIVE_CONFIG_FILE)
  const text = fs.existsSync(liveFile) ? fs.readFileSync(liveFile, 'utf8') : null
  let refused: string | null = null
  if (text !== null) {
    try {
      readLiveConfig(layout.liveRoot)
    } catch (cause: unknown) {
      refused = cause instanceof Error ? cause.message : String(cause)
    }
  }
  const named = text === null ? null : namedIn(text)
  const day = localDay(deps.now)
  const source = named === null ? null : path.resolve(named)
  const moved = source === null ? null : movedNameOf(source, day)
  // The old folder under ANY day's `.moved-` name when the source is not there: a window closed yesterday (review m3).
  const earlier = source !== null && !fs.existsSync(source) && fs.existsSync(path.dirname(source))
    ? fs.readdirSync(path.dirname(source)).filter((name) => name.startsWith(`${path.basename(source)}.moved-`)).map((name) => path.join(path.dirname(source), name))
    : []
  const candidates = [...new Set([layout.target, copyingOf(layout.target), ...(moved === null ? [] : [moved]), ...earlier])]
  const held = await portHeld(layout.journalPort)
  return {
    runFromLive: fs.existsSync(path.join(layout.devRoot, LIVE_CONFIG_FILE)),
    liveConfig: text === null ? null : { named, refused },
    holder: held ? { held: true, health: await patientHealth(layout.journalPort) } : { held: false },
    terminal: await deps.terminal(),
    sourceBytes: source !== null && fs.existsSync(source) ? bytesUnder(source) : 0,
    freeBytes: freeBytesOf(path.dirname(path.resolve(layout.target))),
    leftovers: candidates.filter((folder) => fs.existsSync(folder)),
    ignored: source === null || moved === null ? null : gitIgnores(path.dirname(source), `${path.basename(moved)}/hamrah.db`),
    day,
  }
}
