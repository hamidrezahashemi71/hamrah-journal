import fs from 'node:fs'
import path from 'node:path'

import ts from 'typescript'

import { OPT_OUT, REPO_ROOT } from '../lib/harness.ts'

/**
 * **OPT-0 §2 — locale keys nothing reads.** Every `client/**\/locale/en.ts` (the shape its `fa.ts` must match, D-152)
 * is parsed — never run — with the TypeScript compiler, and each leaf key is looked for as a word in the files that
 * could read it: its feature folder and every importer of its `locale/` folder. A key found there is used. A key found
 * only elsewhere in `client/` or `shared/` is **weak** (a words object may be handed on). A key found nowhere is
 * **unused**. A sub-table written `satisfies Record<…>` is indexed by a value (`reasons[reason]`) and is never judged.
 * Writes `opt/out/audit/locale-keys.{json,md}`.
 *
 *     node opt/audit/locale-keys.ts
 */

const CLIENT = path.join(REPO_ROOT, 'client')
const SHARED = path.join(REPO_ROOT, 'shared')
const BLOCK_COMMENT = /\/\*[\s\S]*?\*\//g

function walk(directory: string, accept: (file: string) => boolean, found: string[] = []): string[] {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const child = path.join(directory, entry.name)
    if (entry.isDirectory()) walk(child, accept, found)
    else if (accept(child)) found.push(child)
  }
  return found
}

const stripComments = (text: string): string => text.replace(BLOCK_COMMENT, ' ').replace(/(^|[^:])\/\/.*$/gm, '$1')

function unwrap(node: ts.Expression): { object: ts.ObjectLiteralExpression | null; map: boolean } {
  let current: ts.Expression = node
  let map = false
  while (ts.isSatisfiesExpression(current) || ts.isAsExpression(current) || ts.isParenthesizedExpression(current)) {
    if (ts.isSatisfiesExpression(current) && /^Record</.test(current.type.getText())) map = true
    current = current.expression
  }
  return { object: ts.isObjectLiteralExpression(current) ? current : null, map }
}

/** Leaf key paths of an en.ts default export, and the paths of value-indexed sub-tables. Pure. */
export function keysOf(source: string): { leaves: string[][]; maps: string[][] } {
  const file = ts.createSourceFile('en.ts', source, ts.ScriptTarget.ES2023, true)
  let exported: string | null = null
  file.forEachChild((node) => {
    if (ts.isExportAssignment(node) && ts.isIdentifier(node.expression)) exported = node.expression.text
  })
  let root: ts.ObjectLiteralExpression | null = null
  file.forEachChild((node) => {
    if (!ts.isVariableStatement(node)) return
    for (const declaration of node.declarationList.declarations) {
      if (ts.isIdentifier(declaration.name) && declaration.name.text === exported && declaration.initializer !== undefined) {
        root = unwrap(declaration.initializer).object
      }
    }
  })
  const leaves: string[][] = []
  const maps: string[][] = []
  const visit = (object: ts.ObjectLiteralExpression, at: string[]): void => {
    for (const property of object.properties) {
      const name = property.name !== undefined && (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)) ? property.name.text : null
      if (name === null) continue
      const here = [...at, name]
      if (ts.isPropertyAssignment(property)) {
        const inner = unwrap(property.initializer)
        if (inner.map) maps.push(here)
        else if (inner.object !== null) visit(inner.object, here)
        else leaves.push(here)
      } else {
        leaves.push(here)
      }
    }
  }
  if (root !== null) visit(root, [])
  return { leaves, maps }
}

const wordIn = (word: string, text: string): boolean => new RegExp(`(?<![\\w$])${word.replace(/\$/g, '\\$')}(?![\\w$])`).test(text)

function featureFolderOf(localeDir: string): string {
  const relative = path.relative(CLIENT, localeDir).split(path.sep)
  if (relative[0] === 'features' && relative[1] !== undefined) return path.join(CLIENT, 'features', relative[1])
  return path.dirname(localeDir)
}

function main(): void {
  const isLocale = (file: string): boolean => file.split(path.sep).includes('locale')
  const code = walk(CLIENT, (file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
  const texts = new Map(code.map((file) => [file, stripComments(fs.readFileSync(file, 'utf8'))]))
  const elsewhere = [...code.filter((file) => !isLocale(file)), ...walk(SHARED, (file) => /\.ts$/.test(file) && !/\.test\.ts$/.test(file))]
    .map((file) => texts.get(file) ?? stripComments(fs.readFileSync(file, 'utf8')))
    .join('\n')

  const rows: { locale: string; leaves: number; maps: number; unused: string[]; weak: string[] }[] = []
  for (const english of walk(CLIENT, (file) => file.endsWith(`${path.sep}locale${path.sep}en.ts`))) {
    const localeDir = path.dirname(english)
    const { leaves, maps } = keysOf(fs.readFileSync(english, 'utf8'))
    const feature = featureFolderOf(localeDir)
    const scope = code
      .filter((file) => !isLocale(file) && (file.startsWith(`${feature}${path.sep}`) || (texts.get(file) ?? '').includes(path.basename(path.dirname(localeDir)))))
      .filter((file) => file.startsWith(`${feature}${path.sep}`) || [...(texts.get(file) ?? '').matchAll(/from\s+'([^']+\/locale(?:\/index)?(?:\.ts)?)'/g)].some((match) => path.resolve(path.dirname(file), match[1] ?? '').startsWith(localeDir)))
      .map((file) => texts.get(file) ?? '')
      .join('\n')
    const unused: string[] = []
    const weak: string[] = []
    for (const leaf of leaves) {
      const word = leaf[leaf.length - 1] ?? ''
      if (!/^[A-Za-z_$][\w$]*$/.test(word) || wordIn(word, scope)) continue
      if (wordIn(word, elsewhere)) weak.push(leaf.join('.'))
      else unused.push(leaf.join('.'))
    }
    rows.push({ locale: path.relative(REPO_ROOT, english).split(path.sep).join('/'), leaves: leaves.length, maps: maps.length, unused, weak })
  }

  const out = path.join(OPT_OUT, 'audit')
  fs.mkdirSync(out, { recursive: true })
  fs.writeFileSync(path.join(out, 'locale-keys.json'), `${JSON.stringify(rows, null, 2)}\n`)
  const count = (pick: (row: (typeof rows)[number]) => number): number => rows.reduce((sum, row) => sum + pick(row), 0)
  const md = [
    `${String(rows.length)} locale pairs, ${String(count((row) => row.leaves))} leaf keys (+${String(count((row) => row.maps))} value-indexed tables, not judged); **${String(count((row) => row.unused.length))} unused** (the word appears nowhere in client/ or shared/ outside locale files); ${String(count((row) => row.weak.length))} weak (not in the feature or its importers, but the word appears elsewhere).`,
    '',
    '| locale (en.ts; fa.ts mirrors it) | leaves | unused | weak |',
    '|---|--:|---|---|',
    ...rows
      .filter((row) => row.unused.length > 0 || row.weak.length > 0)
      .sort((a, b) => b.unused.length - a.unused.length || b.weak.length - a.weak.length)
      .map((row) => `| ${row.locale} | ${String(row.leaves)} | ${row.unused.join(' ')} | ${row.weak.join(' ')} |`),
  ]
  fs.writeFileSync(path.join(out, 'locale-keys.md'), `${md.join('\n')}\n`)
  console.log(md[0])
}

main()
