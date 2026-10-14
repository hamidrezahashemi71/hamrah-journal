import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

import type { OpenFolderAnswer } from '../../shared/schemas/day-review.ts'
import { folderOf, type ExportAccount } from '../domain/day-export/names.ts'

/**
 * **«باز کردن پوشه» — an exported folder, opened in Windows Explorer** (WRAP-1 item 2, D-544). The first process this
 * server starts, and the whole of it is here:
 *
 * - **The folder is the server's own, never the request's.** The client names an account and a day; the path is
 *   worked out again from the export root and `folderOf`, exactly as the export wrote it, and refused unless it lies
 *   inside the export root and is a folder that exists. No path from the page reaches `explorer.exe`.
 * - **One program, one argument, no shell**: `spawn('explorer.exe', [folder])`, detached and not waited on. Explorer's
 *   exit code means nothing (it answers 1 when it opened the window), so none is read; a failure to start is logged.
 * - **Only his journal opens a window.** A run with `HAMRAH_DATA_ROOT` set — every test and every e2e shard — gets an
 *   opener that opens nothing (`folderOpenerFor`), by the same line `resolveExportRoot` draws (D-542).
 * - The server listens on 127.0.0.1 alone (`main.ts`), so the route is reached from this machine only.
 */
export type FolderOpener = (folder: string) => void

export function folderOpenerFor(env: NodeJS.ProcessEnv): FolderOpener {
  if ((env.HAMRAH_DATA_ROOT?.trim() ?? '') !== '') return () => undefined
  return (folder) => {
    const child = spawn('explorer.exe', [folder], { detached: true, stdio: 'ignore', shell: false })
    child.on('error', (cause) => { console.error(`[open-folder] explorer.exe did not start: ${cause.message}`) })
    child.unref()
  }
}

export interface OpenFolderDeps {
  readonly exportRoot: string | null
  readonly open: FolderOpener
}

/** The day's folder (`day`), or the account's (`null`), opened — or the reason it was not. Never throws. */
export function openExportFolder({ exportRoot, open }: OpenFolderDeps, account: ExportAccount, all: readonly ExportAccount[], day: string | null): OpenFolderAnswer {
  if (exportRoot === null) return { ok: false, error: 'no export folder is configured for this journal' }
  const root = path.resolve(exportRoot)
  const accountFolder = path.join(root, folderOf(account, all))
  const folder = day === null ? accountFolder : path.join(accountFolder, day)
  const inside = path.relative(root, folder)
  if (inside === '' || inside.startsWith('..') || path.isAbsolute(inside)) return { ok: false, error: 'the folder is outside the export folder' }
  if (!isFolder(folder)) return { ok: false, error: 'nothing has been exported there yet' }
  open(folder)
  return { ok: true }
}

function isFolder(folder: string): boolean {
  try {
    return fs.statSync(folder).isDirectory()
  } catch {
    return false
  }
}
