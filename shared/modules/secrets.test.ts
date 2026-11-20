import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import ts from 'typescript'
import { describe, expect, it } from 'vitest'

import { AI_KEY_FILE } from '../../server/ai/key-store.ts'
import { areaOf } from '../../server/dev/ratchets/module-folders.ts'
import { EXECUTOR_TOKEN_FILE } from '../../server/executor/token-store.ts'
import { TELEGRAM_FILE } from '../../server/live/telegram.ts'
import { ROOT, SCANNED_DIRECTORIES, sourceFilesUnder } from '../source-files.ts'
import { MANIFESTS } from './registry.ts'

/**
 * **Every file read under the secrets root is a manifest's** (MOD-1, D-1058). Read through the TypeScript AST: every
 * `join(…)` in product code (tests, fixtures, test support and `server/dev/` out) with `secretsRoot` among its
 * arguments, or the path segment `'secrets'`, gives the file after it — a string, or one of the stores' own constants
 * (imported here, never repeated). Per area (`areaOf`), the names found **equal** the manifest's `secrets`. The one
 * join with nothing after `'secrets'` is the folder's own definition (`server/db/paths.ts`); any other is red, and so
 * is an `fs` call handed the secrets root itself — a listing or a removal of the folder.
 */
const CONSTANTS: Readonly<Record<string, string>> = { AI_KEY_FILE, EXECUTOR_TOKEN_FILE, TELEGRAM_FILE }

const FOLDER_DEFINED_IN = 'server/db/paths.ts'

const isProduct = (file: string): boolean =>
  !/\.test\.tsx?$/.test(file) && !/(^|\/)(fixtures?|test-support)(\/|-)/.test(file) && !file.startsWith('server/dev/')

interface Site { readonly file: string; readonly name: string | null }

const calleeName = (call: ts.CallExpression): string =>
  ts.isPropertyAccessExpression(call.expression) ? call.expression.name.text : ts.isIdentifier(call.expression) ? call.expression.text : ''

const isSecretsRoot = (node: ts.Expression): boolean => ts.isIdentifier(node) && /^secretsRoot$/i.test(node.text)
const isSecretsSegment = (node: ts.Expression): boolean => ts.isStringLiteral(node) && node.text === 'secrets'

function nameOf(node: ts.Expression | undefined): string | null {
  if (node === undefined) return null
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text
  if (ts.isIdentifier(node)) return CONSTANTS[node.text] ?? `unknown constant ${node.text}`
  return `an expression: ${node.getText()}`
}

function sitesIn(file: string): { sites: Site[]; folderCalls: string[] } {
  const source = ts.createSourceFile(file, readFileSync(join(ROOT, file), 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const sites: Site[] = []
  const folderCalls: string[] = []
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) {
      const callee = calleeName(node)
      const at = node.arguments.findIndex((argument) => isSecretsRoot(argument) || isSecretsSegment(argument))
      if ((callee === 'join' || callee === 'resolve') && at !== -1) sites.push({ file, name: nameOf(node.arguments[at + 1]) })
      const first = node.arguments[0]
      if (callee.endsWith('Sync') && callee !== 'mkdirSync' && first !== undefined && isSecretsRoot(first)) folderCalls.push(`${file}: ${callee}`)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return { sites, folderCalls }
}

const found = SCANNED_DIRECTORIES.flatMap((directory) => sourceFilesUnder(directory)).filter(isProduct).map(sitesIn)
const sites = found.flatMap((one) => one.sites)

// A whole-tree scan gets a whole-tree timeout — `no-absence-as-zero.test.ts` says why, with the measurement (PLAN-1).
describe('the secrets each area reads', { timeout: 60_000 }, () => {
  it('finds every file named under the secrets root, each by a name it can resolve', () => {
    expect(sites.filter((site) => site.name === null).map((site) => site.file)).toEqual([FOLDER_DEFINED_IN])
    expect(sites.filter((site) => site.name !== null && !/\.json$/.test(site.name)).map((site) => `${site.file}: ${site.name ?? ''}`)).toEqual([])
    expect(found.flatMap((one) => one.folderCalls)).toEqual([])
  })

  it('equals each manifest’s secrets, area by area — and core reads none', () => {
    for (const manifest of MANIFESTS) {
      const read = sites.filter((site) => site.name !== null && areaOf(site.file) === manifest.id).map((site) => site.name ?? '')
      expect([...new Set(read)].sort(), manifest.id).toEqual([...manifest.secrets].sort())
    }
    expect(sites.filter((site) => site.name !== null && areaOf(site.file) === 'core').map((site) => `${site.file}: ${site.name ?? ''}`)).toEqual([])
  })
})
