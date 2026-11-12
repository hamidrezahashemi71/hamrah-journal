import fs from 'node:fs'
import path from 'node:path'

import { OPT_OUT, REPO_ROOT } from '../lib/harness.ts'

/**
 * **OPT-0 §2 — CSS-module classes no component reads.** For every `client/**\/*.module.css`: the classes its rules
 * name, against what its importers read (`x.name`, `x['name']`, and `composes:`). An importer that indexes the module
 * with an expression (`styles[tone]`) makes a static answer impossible: such a module's unread classes are listed as
 * **unverifiable**, never as unused. Writes `opt/out/audit/css-modules.{json,md}`.
 *
 *     node opt/audit/css-modules.ts
 */

const CLIENT = path.join(REPO_ROOT, 'client')
const BLOCK_COMMENT = /\/\*[\s\S]*?\*\//g

function walk(directory: string, accept: (file: string) => boolean, found: string[] = []): string[] {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const child = path.join(directory, entry.name)
    if (entry.isDirectory()) walk(child, accept, found)
    else if (accept(child)) found.push(child)
  }
  return found
}

/** The class names a stylesheet's selectors use, outside comments, strings and `:global(…)`. Pure. */
export function classesIn(css: string): Set<string> {
  const text = css.replace(BLOCK_COMMENT, ' ').replace(/'[^']*'|"[^"]*"/g, '""').replace(/:global\([^)]*\)/g, ' ')
  const classes = new Set<string>()
  // Only selector text: what comes before a `{`, never declarations (`0.5rem` would read as a class).
  for (const selector of text.split('}').map((rule) => rule.split('{')[0] ?? '')) {
    for (const match of selector.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) if (match[1] !== undefined) classes.add(match[1])
  }
  return classes
}

/** Classes a stylesheet composes from itself (`composes: a b;` with no `from`). Pure. */
export function composedIn(css: string): Set<string> {
  const used = new Set<string>()
  for (const match of css.replace(BLOCK_COMMENT, ' ').matchAll(/composes\s*:\s*([^;]+);/g)) {
    const value = match[1] ?? ''
    if (/\bfrom\b/.test(value)) continue
    for (const name of value.trim().split(/\s+/)) used.add(name)
  }
  return used
}

interface Reads { readonly names: Set<string>; dynamic: boolean }

/** What `binding` reads in `source`: dotted and quoted-bracket names; `dynamic` if it is indexed by an expression. */
export function readsOf(source: string, binding: string): Reads {
  const names = new Set<string>()
  const escaped = binding.replace(/\$/g, '\\$')
  for (const match of source.matchAll(new RegExp(`(?<![\\w$.])${escaped}\\.([_a-zA-Z$][\\w$]*)`, 'g'))) if (match[1] !== undefined) names.add(match[1])
  for (const match of source.matchAll(new RegExp(`(?<![\\w$.])${escaped}\\[\\s*(['"\`])([^'"\`]+)\\1\\s*\\]`, 'g'))) if (match[2] !== undefined) names.add(match[2])
  const dynamic = new RegExp(`(?<![\\w$.])${escaped}\\[\\s*[^'"\`\\s]`).test(source) || new RegExp(`\\.\\.\\.${escaped}\\b|\\(${escaped}\\)|[,(]\\s*${escaped}\\s*[,)]`).test(source)
  return { names, dynamic }
}

function main(): void {
  const sheets = walk(CLIENT, (file) => file.endsWith('.module.css'))
  const sources = walk(CLIENT, (file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
  const importers = new Map<string, { file: string; binding: string }[]>()
  for (const file of sources) {
    const text = fs.readFileSync(file, 'utf8')
    for (const match of text.matchAll(/import\s+(\w+)\s+from\s+'([^']+\.module\.css)'/g)) {
      const [, binding, specifier] = match
      if (binding === undefined || specifier === undefined) continue
      const sheet = path.resolve(path.dirname(file), specifier)
      const list = importers.get(sheet) ?? []
      list.push({ file, binding })
      importers.set(sheet, list)
    }
  }

  const rows: { sheet: string; classes: number; unused: string[]; unverifiable: string[]; importers: number }[] = []
  for (const sheet of sheets) {
    const css = fs.readFileSync(sheet, 'utf8')
    const classes = classesIn(css)
    const read = new Set<string>(composedIn(css))
    let dynamic = false
    for (const { file, binding } of importers.get(sheet) ?? []) {
      const reads = readsOf(fs.readFileSync(file, 'utf8'), binding)
      for (const name of reads.names) read.add(name)
      dynamic ||= reads.dynamic
    }
    const unread = [...classes].filter((name) => !read.has(name)).sort()
    rows.push({
      sheet: path.relative(REPO_ROOT, sheet).split(path.sep).join('/'),
      classes: classes.size,
      unused: dynamic ? [] : unread,
      unverifiable: dynamic ? unread : [],
      importers: (importers.get(sheet) ?? []).length,
    })
  }

  const out = path.join(OPT_OUT, 'audit')
  fs.mkdirSync(out, { recursive: true })
  fs.writeFileSync(path.join(out, 'css-modules.json'), `${JSON.stringify(rows, null, 2)}\n`)
  const total = rows.reduce((sum, row) => sum + row.classes, 0)
  const unused = rows.reduce((sum, row) => sum + row.unused.length, 0)
  const unverifiable = rows.reduce((sum, row) => sum + row.unverifiable.length, 0)
  const md = [
    `${String(rows.length)} CSS modules, ${String(total)} classes; **${String(unused)} unread** in statically-read modules; ${String(unverifiable)} unread in modules indexed dynamically (unverifiable); ${String(rows.filter((row) => row.importers === 0).length)} modules imported by nothing.`,
    '',
    '| module | importers | classes | unread (static) | unread (dynamic module — check by hand) |',
    '|---|--:|--:|---|---|',
    ...rows
      .filter((row) => row.unused.length > 0 || row.unverifiable.length > 0 || row.importers === 0)
      .sort((a, b) => b.unused.length - a.unused.length)
      .map((row) => `| ${row.sheet} | ${String(row.importers)} | ${String(row.classes)} | ${row.unused.join(' ')} | ${row.unverifiable.join(' ')} |`),
  ]
  fs.writeFileSync(path.join(out, 'css-modules.md'), `${md.join('\n')}\n`)
  console.log(md[0])
}

main()
