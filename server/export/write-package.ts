import fs from 'node:fs'
import path from 'node:path'

import { resolveMediaPath } from '../media/storage.ts'

/** One image to copy into the package: where it is under the media root, and its file name inside `images/`. */
export interface PackageImage {
  readonly mediaPath: string
  readonly file: string
}

export interface DayPackage {
  /** The account's folder name, already made safe (`aliasOf`), and the day's — `YYYY-MM-DD`. */
  readonly alias: string
  readonly day: string
  readonly markdown: string
  readonly csv: string
  readonly images: readonly PackageImage[]
}

const SAFE_SEGMENT = /^[^\\/:*?"<>|\0]+$/

/**
 * **One day's AI package, written whole or not at all** (owner's item 9, D-542):
 * `<exportRoot>/<alias>/<day>/` holding `day.md`, `trades.csv` and `images/`.
 *
 * - **Built beside the day's folder, then swapped in**: a temp folder under the same account folder, filled, and only
 *   then put in the day's place. A reader — he, or an AI he pointed at the folder — never sees half a package.
 * - **A failure leaves the previous export standing, whole** (`data-integrity-reviewer`). The day's old folder is not
 *   deleted in place — with `trades.csv` open in Excel that removed everything else and then failed. It is MOVED aside
 *   first, and a folder's rename fails as one piece on Windows when any file in it is held open; only once the new one
 *   is in its place is the old one removed. If the new one cannot be put there, the old one is moved back.
 * - **A re-export replaces that one day's folder and touches nothing else.** The removals here are of that day's own
 *   previous folder, moved aside, and of this call's temp folder — both under `<alias>/`, inside the export root.
 * - **Nothing here is the journal's**: the images are copies, the media root is only read (`resolveMediaPath` refuses a
 *   path that leaves it), and no file is written anywhere but under `exportRoot`.
 *
 * Returns the day folder's path relative to the export root, which is all a caller needs to say where it went.
 */
export function writeDayPackage(exportRoot: string, mediaRoot: string, pack: DayPackage, tempName: string): string {
  const root = path.resolve(exportRoot)
  for (const segment of [pack.alias, pack.day, tempName, ...pack.images.map((image) => image.file)]) {
    if (!SAFE_SEGMENT.test(segment) || segment === '.' || segment === '..') throw new Error(`not a file name an export may use: ${segment}`)
  }
  const account = path.join(root, pack.alias)
  const target = path.join(account, pack.day)
  if (!target.startsWith(root + path.sep)) throw new Error('an export is written inside the export root, and nowhere else')

  writeFolderWhole(account, pack.day, tempName, (temporary) => {
    fs.mkdirSync(path.join(temporary, 'images'))
    fs.writeFileSync(path.join(temporary, 'day.md'), pack.markdown, 'utf8')
    fs.writeFileSync(path.join(temporary, 'trades.csv'), pack.csv, 'utf8')
    for (const image of pack.images) fs.copyFileSync(resolveMediaPath(mediaRoot, image.mediaPath), path.join(temporary, 'images', image.file))
  })
  return path.join(pack.alias, pack.day)
}

/**
 * **A folder written whole or not at all** — the day package's swap (above), shared with the analytics export
 * (ANALYTICS-1). `fill` writes into a temp folder beside the target; only then is the old folder MOVED aside, the new
 * one renamed into its place, and the old one removed. A failure at any step leaves the previous folder standing,
 * whole, and removes only this call's temp folder. Both names are under `parent`; nothing else is touched.
 */
export function writeFolderWhole(parent: string, name: string, tempName: string, fill: (temporary: string) => void): void {
  // Checked here, not only by callers: this function renames and REMOVES folders, so a `..` or a separator in either
  // name must never be able to point it outside `parent` (data-integrity-reviewer, ANALYTICS-1).
  for (const segment of [name, tempName]) {
    if (!SAFE_SEGMENT.test(segment) || segment === '.' || segment === '..') throw new Error(`not a file name an export may use: ${segment}`)
  }
  const target = path.join(parent, name)
  const temporary = path.join(parent, `.tmp-${tempName}`)
  const previous = path.join(parent, `.old-${tempName}`)

  fs.mkdirSync(temporary, { recursive: true })
  try {
    fill(temporary)
    const replaces = fs.existsSync(target)
    if (replaces) fs.renameSync(target, previous)
    try {
      fs.renameSync(temporary, target)
    } catch (cause: unknown) {
      if (replaces) fs.renameSync(previous, target)
      throw cause
    }
  } catch (cause: unknown) {
    fs.rmSync(temporary, { recursive: true, force: true })
    throw cause
  }
  // The new folder is in place. A previous one that cannot be removed now is litter beside it, not a failed export.
  try {
    fs.rmSync(previous, { recursive: true, force: true })
  } catch {
    // Left beside the folder, under a name no export uses.
  }
}
