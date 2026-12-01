import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import ts from 'typescript'
import { describe, expect, it } from 'vitest'

import { ROOT, sourceFilesUnder } from '../../shared/source-files.ts'

/**
 * **The one statement that destroys a card has one home, and the disk is only emptied where it says why** (14g, D-224).
 *
 * 14e stopped using the cascade; 14g brought it back for `deleteCardPermanently` alone. The next `DELETE FROM cards`
 * someone writes — a purge, a "clear the day", a test helper promoted to the server — would fire the same cascade and
 * the same `SET NULL` without the two steps, the confirmation, or the ordering. So this walks the server's source and
 * holds four things still:
 *
 * 1. `DELETE FROM cards` appears in exactly one top-level declaration.
 * 2. `deleteMediaFiles` is called only where `MEDIA_UNLINKERS` says, **exactly** that many times per site. The brief
 *    for 14g asked for "nothing else unlinks media"; that was not true before it — an image, an account, a restore
 *    and an upload that failed half-way each remove files, rightly — so the honest guard is a list with reasons.
 * 3. Nothing else calls `rm`/`unlink` at all, other than the backup store and the reset script, which never touch
 *    `media/` — so a new unlinker cannot route around (2) by calling `fs` directly.
 * 4. Nothing imports or re-exports `deleteMediaFiles` under another name, so (2) cannot be routed around by a rename.
 *
 * The TypeScript AST, as `cards-visibility.test.ts` does: prose in comments is full of these words.
 *
 * ## What this cannot see, said plainly
 *
 * - **SQL assembled from pieces** — `'DELETE FROM ' + table`, or a template whose table name is an interpolation. Only a
 *   literal that spells the statement out is found; the repositories write each statement in one piece, which is what
 *   makes the check possible (the same limit `cards-visibility.test.ts` states).
 * - **A cascade from above.** `DELETE FROM accounts` removes cards too; that is `deleteAccount`, which is on the list
 *   below for its files, and its own tests hold its rows.
 * - **An unlink under another name** is *refused* rather than seen through: importing `deleteMediaFiles` under an
 *   alias fails (4), so every call is spelled with its real name (`data-integrity-reviewer`, 14g). A call through a
 *   namespace (`storage.deleteMediaFiles(...)`) is counted like a plain one.
 */

const DESTROYS_CARDS = /\bDELETE\s+FROM\s+cards\b/i

const DESTROYER = 'server/repository/deleted-cards.ts#deleteCardPermanently'

/** Each site that unlinks media, how many calls it makes, and why it is allowed to. */
const MEDIA_UNLINKERS: Readonly<Record<string, { calls: number; why: string }>> = {
  'server/repository/deleted-cards.ts#deleteCardPermanently': { calls: 1, why: 'a deleted card destroyed on purpose' },
  'server/repository/card-images.ts#deleteCardImage': { calls: 1, why: 'one image removed from a live card' },
  'server/repository/accounts.ts#deleteAccount': { calls: 1, why: 'an account and everything under it' },
  'server/backup/restore.ts#restoreStoredBackup': { calls: 2, why: 'the files the replaced journal used, or a failed restore copied' },
  'server/http/card-image-routes.ts#cardImageRoutes': { calls: 1, why: 'an upload whose row failed: the files it just wrote (moved out of app.ts whole, FIELD-1E)' },
  'server/http/card-image-copies.ts#withCopiedFiles': { calls: 1, why: 'a paste or a duplicate that failed part-way: the copies it just wrote, never a source file (UX-4; PLAN-DUP-1 moved it out of card-copy.ts whole)' },
  'server/live/shots.ts#createShotPass': { calls: 1, why: 'a chart picture whose row failed: the file it just wrote under media/ (5L-C, D-547)' },
}

/** Every other direct removal from disk — none of them under `media/`. */
const OTHER_REMOVERS: Readonly<Record<string, { calls: number; why: string }>> = {
  'server/media/storage.ts#writeMediaFile': { calls: 1, why: 'its own temp file, after a failed write' },
  'server/media/storage.ts#deleteMediaFiles': { calls: 1, why: 'the unlink the list above is about' },
  'server/media/storage.ts#copyMediaFile': { calls: 1, why: 'its own temp file, after a failed copy' },
  'server/backup/store.ts#writeBackup': { calls: 2, why: 'a same-second backup folder, and its own temp folder' },
  'server/backup/store.ts#prune': { calls: 2, why: 'backups past BACKUPS_KEPT, and crashed temp folders' },
  'server/db/reset.ts#resetDataRoot': { calls: 2, why: 'db:reset, which refuses data/ unless its path is typed (D-202)' },
  'server/live/shot-files.ts#createShotFiles': { calls: 1, why: 'a chart picture just taken onto its card, from MetaTrader’s Common shots folder — the EA’s out-tray, never under media/ (5L-C, D-547)' },
  'server/export/write-package.ts#writeFolderWhole': { calls: 2, why: 'an export folder being replaced — the AI package of a day (D-542) or an analytics export (D-794) — and its own temp folder, under the export root, never under the journal' },
  'server/live/telegram.ts#createTelegramStore': { calls: 1, why: 'his Telegram settings, when he turns Telegram off — one named file under data/secrets/, never under media/ (5L-D, D-553)' },
  'server/sim/engine.ts#takeEngineLock': { calls: 2, why: 'the simulator’s own engine.lock in its SIM root — a dead holder’s, and its own when the engine ends; never under data/ (rootRefusals runs first) nor media/ (SIM-3, D-750)' },
  'server/db/pre-migration-image.ts#imageBeforeMigrations': {
    calls: 3,
    why: 'its own image folder when the copy or its verification failed, so nothing half-written is left where a later reader would trust it; and the -shm and empty -wal the verification read leaves beside the copy (D-261b). It only ever removes inside the folder it just created, and never under media/',
  },
  'server/dev/start-time.ts#removeOwnRoots': { calls: 1, why: 'pnpm verify\'s idle start-time measurement: the temp data roots it made a moment before under the OS temp folder (mkdtemp) — never data/, data-e2e/ or media/ (D-957)' },
}

const UNLINKER = 'deleteMediaFiles'

const REMOVING_METHODS = new Set(['rm', 'rmSync', 'unlink', 'unlinkSync', 'rmdir', 'rmdirSync'])

export interface Sites {
  destroyers: string[]
  mediaUnlinks: Record<string, number>
  removals: Record<string, number>
  /** `import { deleteMediaFiles as x }` or `export { deleteMediaFiles as x }` — a call to `x` would go uncounted. */
  aliases: string[]
}

/** The outermost statement's name — see `cards-visibility.test.ts`, whose rule this copies. */
function topLevelName(node: ts.Node): string {
  let current = node
  while (!ts.isSourceFile(current.parent)) current = current.parent
  if (ts.isFunctionDeclaration(current) && current.name !== undefined) return current.name.text
  if (ts.isVariableStatement(current)) {
    const [declaration] = current.declarationList.declarations
    if (declaration !== undefined && ts.isIdentifier(declaration.name)) return declaration.name.text
  }
  return '<top level>'
}

function literalText(node: ts.Node): string | null {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text
  if (ts.isTemplateExpression(node)) return node.head.text + node.templateSpans.map((span) => '${}' + span.literal.text).join('')
  return null
}

const bump = (tally: Record<string, number>, site: string): void => {
  tally[site] = (tally[site] ?? 0) + 1
}

export function sitesIn(path: string, text: string, into: Sites): void {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)

  const visit = (node: ts.Node): void => {
    const site = (): string => `${path}#${topLevelName(node)}`
    const sql = literalText(node)
    if (sql !== null && DESTROYS_CARDS.test(sql)) into.destroyers.push(site())

    if (ts.isCallExpression(node)) {
      const callee = node.expression
      if (ts.isIdentifier(callee) && callee.text === UNLINKER) bump(into.mediaUnlinks, site())
      if (ts.isPropertyAccessExpression(callee) && callee.name.text === UNLINKER) bump(into.mediaUnlinks, site())
      if (ts.isPropertyAccessExpression(callee) && REMOVING_METHODS.has(callee.name.text)) bump(into.removals, site())
    }

    const renamed = (ts.isImportSpecifier(node) || ts.isExportSpecifier(node)) && node.propertyName?.text === UNLINKER
    if (renamed) into.aliases.push(`${path}: ${node.getText(source)}`)
    ts.forEachChild(node, visit)
  }
  visit(source)
}

const isTestFile = (path: string): boolean => path.endsWith('.test.ts') || path.startsWith('server/test-support/')

function serverSites(): Sites {
  const sites: Sites = { destroyers: [], mediaUnlinks: {}, removals: {}, aliases: [] }
  for (const path of sourceFilesUnder('server').filter((file) => !isTestFile(file))) {
    sitesIn(path, readFileSync(join(ROOT, path), 'utf8'), sites)
  }
  return sites
}

const callsOf = (list: Readonly<Record<string, { calls: number }>>): Record<string, number> =>
  Object.fromEntries(Object.entries(list).map(([site, { calls }]) => [site, calls]))

describe('the cascade has one caller', () => {
  const sites = serverSites()

  it('DELETE FROM cards is written in exactly one place: the permanent delete', () => {
    expect(sites.destroyers).toEqual([DESTROYER])
  })

  it('media is unlinked only where MEDIA_UNLINKERS says, as many times as it says', () => {
    expect(sites.mediaUnlinks).toEqual(callsOf(MEDIA_UNLINKERS))
  })

  it('nothing else removes a file from disk', () => {
    expect(sites.removals).toEqual(callsOf(OTHER_REMOVERS))
  })

  it('nothing imports or re-exports deleteMediaFiles under another name', () => {
    expect(sites.aliases).toEqual([])
  })
})

describe('the guard itself', () => {
  const walk = (code: string): Sites => {
    const sites: Sites = { destroyers: [], mediaUnlinks: {}, removals: {}, aliases: [] }
    sitesIn('server/x.ts', code, sites)
    return sites
  }

  it('finds a DELETE in a plain string and in a template, and names the function', () => {
    expect(walk("export function a() { db.prepare('DELETE FROM cards WHERE id = ?') }").destroyers).toEqual(['server/x.ts#a'])
    expect(walk('const b = () => db.prepare(`delete  from cards WHERE ${visible("deleted")}`)').destroyers).toEqual(['server/x.ts#b'])
  })

  it('ignores comments, other tables, and a mere mention of cards', () => {
    const code = "// DELETE FROM cards\nconst q = 'DELETE FROM card_images'\nconst r = 'SELECT id FROM cards'"
    expect(walk(code).destroyers).toEqual([])
  })

  it('counts unlinks and removals per site, not per file', () => {
    const code = 'function f() { deleteMediaFiles(r, a); deleteMediaFiles(r, b) }\nfunction g() { fs.rmSync(p); fs.promises.unlink(p) }'
    expect(walk(code)).toEqual({
      destroyers: [],
      mediaUnlinks: { 'server/x.ts#f': 2 },
      removals: { 'server/x.ts#g': 2 },
      aliases: [],
    })
  })

  it('counts a call through a namespace, and flags a renamed import or re-export', () => {
    const code = [
      "import * as storage from '../media/storage.ts'",
      "import { deleteMediaFiles as unlinkFiles } from '../media/storage.ts'",
      "export { deleteMediaFiles as sweep } from '../media/storage.ts'",
      'function h() { storage.deleteMediaFiles(r, a); unlinkFiles(r, a) }',
    ].join('\n')
    const sites = walk(code)
    expect(sites.mediaUnlinks).toEqual({ 'server/x.ts#h': 1 })
    expect(sites.aliases).toHaveLength(2)
  })
})
