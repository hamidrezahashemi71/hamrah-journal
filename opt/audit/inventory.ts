import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

import { OPT_OUT, REPO_ROOT } from '../lib/harness.ts'

/**
 * **OPT-0 §1 — lines and bytes per area and per feature, source vs tests; the 50 largest source files; files per
 * feature.** Tracked files only (`git ls-files`), so nothing generated or ignored is counted. Writes
 * `opt/out/audit/inventory.json` and `inventory.md`; re-run by every OPT slice for its before/after.
 *
 *     node opt/audit/inventory.ts
 */

const CODE = new Set(['.ts', '.tsx', '.css'])
const OTHER_TEXT = new Set(['.sql', '.py', '.mq5', '.mqh', '.ps1', '.html', '.js', '.json', '.cmd', '.vbs'])

export interface FileFacts {
  readonly file: string
  readonly area: string
  readonly role: 'source' | 'test'
  readonly lang: string
  readonly lines: number
  /** Lines left once blank lines and comments are taken out — an estimate (a comment marker inside a string counts). */
  readonly codeLines: number
  readonly bytes: number
}

/** A test file, a spec, a test helper folder — what the gate runs rather than what he runs. Pure. */
export function isTest(file: string): boolean {
  return /\.test\.tsx?$/.test(file) || file.startsWith('e2e/') || /^connector\/tests\//.test(file) || /\/tests?\//.test(file)
}

/** The bucket a file is counted in: a feature folder, a server/shared subfolder, or a top-level folder. Pure. */
export function areaOf(file: string): string {
  const parts = file.split('/')
  if (parts.length === 1) return '(root)'
  const [top = '', second = ''] = parts
  if (top === 'client' && second === 'features') return `client/features/${parts[2] ?? ''}`
  if (file.startsWith('server/db/migrations/')) return 'server/db/migrations'
  if (top === 'client' || top === 'server' || top === 'shared') return parts.length === 2 ? `${top}/(root)` : `${top}/${second}`
  return top
}

const BLOCK_COMMENT = /\/\*[\s\S]*?\*\//g

/** Blank lines, line comments and block comments taken out. Pure, approximate. */
export function codeLineCount(text: string): number {
  const withoutBlocks = text.replace(BLOCK_COMMENT, (block) => block.replace(/[^\n]/g, ''))
  return withoutBlocks.split('\n').filter((line) => {
    const trimmed = line.trim()
    return trimmed !== '' && !trimmed.startsWith('//')
  }).length
}

function lineCount(text: string): number {
  if (text === '') return 0
  const newlines = text.split('\n').length - 1
  return text.endsWith('\n') ? newlines : newlines + 1
}

export function factsOf(file: string, text: string, bytes: number): FileFacts {
  return { file, area: areaOf(file), role: isTest(file) ? 'test' : 'source', lang: path.extname(file) || '(none)', lines: lineCount(text), codeLines: codeLineCount(text), bytes }
}

interface Tally { files: number; lines: number; codeLines: number; bytes: number }
const zero = (): Tally => ({ files: 0, lines: 0, codeLines: 0, bytes: 0 })
function add(tally: Tally, facts: FileFacts): void {
  tally.files += 1
  tally.lines += facts.lines
  tally.codeLines += facts.codeLines
  tally.bytes += facts.bytes
}

function tracked(): string[] {
  return execFileSync('git', ['ls-files', '-z'], { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    .split('\0')
    // Not the measuring tools themselves: an OPT slice compares the product's lines before and after.
    .filter((file) => file !== '' && !file.startsWith('.claude/') && !file.startsWith('opt/'))
}

function kb(bytes: number): string {
  return String(Math.round(bytes / 1024))
}

function main(): void {
  const all: FileFacts[] = []
  for (const file of tracked()) {
    const extension = path.extname(file)
    if (!CODE.has(extension) && !OTHER_TEXT.has(extension)) continue
    const absolute = path.join(REPO_ROOT, file)
    if (!fs.existsSync(absolute)) continue
    const buffer = fs.readFileSync(absolute)
    all.push(factsOf(file, buffer.toString('utf8'), buffer.length))
  }
  const code = all.filter((facts) => CODE.has(facts.lang))

  const byArea = new Map<string, { source: Tally; test: Tally }>()
  for (const facts of code) {
    const entry = byArea.get(facts.area) ?? { source: zero(), test: zero() }
    add(entry[facts.role], facts)
    byArea.set(facts.area, entry)
  }
  const byLang = new Map<string, { source: Tally; test: Tally }>()
  for (const facts of all) {
    const entry = byLang.get(facts.lang) ?? { source: zero(), test: zero() }
    add(entry[facts.role], facts)
    byLang.set(facts.lang, entry)
  }
  const totals = { source: zero(), test: zero() }
  for (const facts of code) add(totals[facts.role], facts)

  const largest = code
    .filter((facts) => facts.role === 'source' && facts.area !== 'server/db/migrations')
    .sort((a, b) => b.lines - a.lines || b.bytes - a.bytes)
    .slice(0, 50)

  const out = path.join(OPT_OUT, 'audit')
  fs.mkdirSync(out, { recursive: true })
  const areas = [...byArea.entries()].sort((a, b) => b[1].source.lines - a[1].source.lines)
  fs.writeFileSync(path.join(out, 'inventory.json'), `${JSON.stringify({ totals, areas, languages: [...byLang.entries()], largest }, null, 2)}\n`)

  const md: string[] = []
  md.push(`TS/TSX/CSS tracked: source ${String(totals.source.files)} files, ${String(totals.source.lines)} lines (${String(totals.source.codeLines)} code), ${kb(totals.source.bytes)} KB; tests ${String(totals.test.files)} files, ${String(totals.test.lines)} lines (${String(totals.test.codeLines)} code), ${kb(totals.test.bytes)} KB.`, '')
  md.push('| language | source files | source lines | test files | test lines |', '|---|--:|--:|--:|--:|')
  for (const [lang, t] of [...byLang.entries()].sort((a, b) => b[1].source.lines - a[1].source.lines)) {
    md.push(`| ${lang} | ${String(t.source.files)} | ${String(t.source.lines)} | ${String(t.test.files)} | ${String(t.test.lines)} |`)
  }
  md.push('', '| area (TS/TSX/CSS) | src files | src lines | src code lines | src KB | test files | test lines | test KB |', '|---|--:|--:|--:|--:|--:|--:|--:|')
  for (const [area, t] of areas) {
    md.push(`| ${area} | ${String(t.source.files)} | ${String(t.source.lines)} | ${String(t.source.codeLines)} | ${kb(t.source.bytes)} | ${String(t.test.files)} | ${String(t.test.lines)} | ${kb(t.test.bytes)} |`)
  }
  md.push('', '| # | largest source file | lines | code lines | KB |', '|--:|---|--:|--:|--:|')
  largest.forEach((facts, index) => {
    md.push(`| ${String(index + 1)} | ${facts.file} | ${String(facts.lines)} | ${String(facts.codeLines)} | ${kb(facts.bytes)} |`)
  })
  fs.writeFileSync(path.join(out, 'inventory.md'), `${md.join('\n')}\n`)
  console.log(`inventory: ${String(code.length)} TS/TSX/CSS files → ${path.relative(REPO_ROOT, out)}/inventory.{json,md}`)
}

main()
