import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

import { OPT_OUT } from '../lib/harness.ts'

/**
 * **OPT-0 §5 — what the one JS file is made of, and what a route split would move out of the first load.**
 *
 * Inputs: the OPT build (`opt/vite.opt.config.ts`, source maps on), source-map-explorer's JSON of its JS file, and
 * dependency-cruiser's graph (`opt/audit/graph.ts`'s input). Bytes are minified bytes attributed through the map; gz
 * per group is the file's own gz ratio applied to the group's share — an estimate (OPT-2 measures the real chunks).
 *
 * A split candidate is a set of root modules that would become `React.lazy` boundaries. Its **moved** bytes are the
 * modules the entry can no longer reach once every edge into the roots is cut — what leaves the initial load — plus the
 * packages only those modules import (package families counted whole: a family stays if anything left imports it).
 *
 *     pnpm dlx source-map-explorer@2.5.3 opt/out/bundle/assets/index-*.js --json opt/out/audit/sme.json --no-border-checks
 *     node opt/audit/bundle.ts
 */

interface Dependency { readonly resolved: string; readonly dependencyTypes: readonly string[] }
interface Module { readonly source: string; readonly dependencies: readonly Dependency[] }

const ENTRY = 'client/main.tsx'
const FAMILIES: readonly (readonly [RegExp, string])[] = [
  [/^(react|react-dom|scheduler)$/, 'react + react-dom'],
  [/^(@radix-ui\/.*|@floating-ui\/.*|aria-hidden|react-remove-scroll.*|react-style-singleton|use-callback-ref|use-sidecar|get-nonce|detect-node-es|tslib)$/, 'radix (+ floating-ui, scroll lock)'],
  [/^(prosemirror-.*|orderedmap|rope-sequence|w3c-keyname)$/, 'prosemirror'],
]

/** `…/node_modules/.pnpm/x@1/node_modules/@scope/name/dist/a.js` → `@scope/name`. Pure. */
export function packageOf(file: string): string | null {
  const at = file.lastIndexOf('node_modules/')
  if (at < 0) return null
  const parts = file.slice(at + 'node_modules/'.length).split('/')
  return parts[0]?.startsWith('@') === true ? `${parts[0]}/${parts[1] ?? ''}` : (parts[0] ?? null)
}
export const familyOf = (name: string): string => FAMILIES.find(([pattern]) => pattern.test(name))?.[1] ?? name

/** Where an app module is counted: its feature folder, else its top folder. Pure. */
export function featureOf(file: string): string {
  const parts = file.split('/')
  if (parts[0] === 'client' && parts[1] === 'features') return `client/features/${parts[2] ?? ''}`
  return parts.length > 2 ? `${parts[0] ?? ''}/${parts[1] ?? ''}` : (parts[0] ?? file)
}

interface Candidate { readonly name: string; readonly roots: readonly string[] }

function main(): void {
  const audit = path.join(OPT_OUT, 'audit')
  const sme = JSON.parse(fs.readFileSync(path.join(audit, 'sme.json'), 'utf8')) as { results: { bundleName: string; totalBytes: number; files: Record<string, { size: number }> }[] }
  const bundle = sme.results[0]
  if (bundle === undefined) throw new Error('sme.json has no result')
  const jsGz = zlib.gzipSync(fs.readFileSync(bundle.bundleName)).length
  const ratio = jsGz / bundle.totalBytes
  const kb = (bytes: number): string => (bytes / 1024).toFixed(1)

  const ownBytes = new Map<string, number>()
  const packageBytes = new Map<string, number>()
  for (const [key, { size }] of Object.entries(bundle.files)) {
    const file = key.replace(/^(\.\.\/)+/, '')
    const name = packageOf(file)
    if (name !== null) packageBytes.set(familyOf(name), (packageBytes.get(familyOf(name)) ?? 0) + size)
    else if (/^(client|shared)\//.test(file)) ownBytes.set(file, size)
  }

  const graph = JSON.parse(fs.readFileSync(path.join(audit, 'depcruise.json'), 'utf8')) as { modules: Module[] }
  const edges = new Map<string, string[]>()
  const packagesOf = new Map<string, Set<string>>()
  for (const module of graph.modules) {
    const runtime = module.dependencies.filter((dependency) => !dependency.dependencyTypes.includes('type-only'))
    edges.set(module.source, runtime.map((dependency) => dependency.resolved).filter((target) => /^(client|shared)\//.test(target)))
    packagesOf.set(module.source, new Set(runtime.map((dependency) => packageOf(dependency.resolved)).filter((name): name is string => name !== null).map(familyOf)))
  }
  const reach = (cut: ReadonlySet<string>, from: readonly string[]): Set<string> => {
    const seen = new Set<string>()
    const stack = [...from]
    while (stack.length > 0) {
      const next = stack.pop()
      if (next === undefined || seen.has(next)) continue
      seen.add(next)
      for (const target of edges.get(next) ?? []) if (!cut.has(target)) stack.push(target)
    }
    return seen
  }
  const familiesOf = (modules: Iterable<string>): Set<string> => {
    const found = new Set<string>()
    for (const module of modules) for (const family of packagesOf.get(module) ?? []) found.add(family)
    return found
  }
  const initial = reach(new Set(), [ENTRY])
  const sumOwn = (modules: Iterable<string>): number => [...modules].reduce((sum, module) => sum + (ownBytes.get(module) ?? 0), 0)

  const tsxImportedFrom = (folder: string): string[] =>
    [...new Set(graph.modules.filter((module) => !module.source.startsWith(folder)).flatMap((module) => (edges.get(module.source) ?? []).filter((target) => target.startsWith(folder) && target.endsWith('.tsx'))))]
  const candidates: Candidate[] = [
    { name: 'stats page', roots: ['client/features/stats/StatsPage.tsx'] },
    { name: 'settings page', roots: ['client/features/settings/SettingsCategories.tsx'] },
    { name: 'lessons page', roots: ['client/features/lessons/LessonsPage.tsx'] },
    { name: 'terminal page', roots: ['client/features/terminal/TerminalPage.tsx'] },
    { name: 'archived accounts page', roots: ['client/features/accounts/ArchivedPage.tsx'] },
    { name: 'SIM shell', roots: ['client/features/sim-switch/SimShell.tsx', 'client/features/sim/TransportBar.tsx'] },
    { name: 'ai-chat (its .tsx entries)', roots: tsxImportedFrom('client/features/ai-chat/') },
    { name: 'note-editor + ProseMirror', roots: tsxImportedFrom('client/features/note-editor/') },
    { name: 'read-screen', roots: tsxImportedFrom('client/features/read-screen/') },
    { name: 'day-review', roots: tsxImportedFrom('client/features/day-review/') },
  ]
  const initialFamilies = familiesOf(initial)
  const movedOf = (roots: readonly string[]): { modules: Set<string>; families: string[] } => {
    const cut = new Set(roots)
    const kept = reach(cut, [ENTRY])
    const modules = new Set([...reach(new Set(), roots)].filter((module) => initial.has(module) && !kept.has(module)))
    const keptFamilies = familiesOf(kept)
    return { modules, families: [...familiesOf(modules)].filter((family) => !keptFamilies.has(family) && initialFamilies.has(family)) }
  }

  const md: string[] = []
  const appTotal = sumOwn(ownBytes.keys())
  const pkgTotal = [...packageBytes.values()].reduce((sum, bytes) => sum + bytes, 0)
  md.push(`JS file ${kb(bundle.totalBytes)} KB minified, ${kb(jsGz)} KB gz (ratio ${ratio.toFixed(3)}). Our code ${kb(appTotal)} KB, packages ${kb(pkgTotal)} KB, unmapped/other ${kb(bundle.totalBytes - appTotal - pkgTotal)} KB. Entry reaches ${String(initial.size)} modules.`, '')
  md.push('| package (family) | KB min | ≈ KB gz |', '|---|--:|--:|')
  for (const [family, bytes] of [...packageBytes.entries()].sort((a, b) => b[1] - a[1])) md.push(`| ${family} | ${kb(bytes)} | ${kb(bytes * ratio)} |`)
  const byFeature = new Map<string, number>()
  for (const [file, bytes] of ownBytes) byFeature.set(featureOf(file), (byFeature.get(featureOf(file)) ?? 0) + bytes)
  md.push('', '| our code, by feature/area | KB min | ≈ KB gz |', '|---|--:|--:|')
  for (const [feature, bytes] of [...byFeature.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40)) md.push(`| ${feature} | ${kb(bytes)} | ${kb(bytes * ratio)} |`)

  md.push('', '| split candidate | roots | modules moved | KB min moved | ≈ KB gz moved | packages moved |', '|---|--:|--:|--:|--:|---|')
  const allRoots: string[] = []
  for (const candidate of candidates) {
    allRoots.push(...candidate.roots)
    const moved = movedOf(candidate.roots)
    const bytes = sumOwn(moved.modules) + moved.families.reduce((sum, family) => sum + (packageBytes.get(family) ?? 0), 0)
    md.push(`| ${candidate.name} | ${String(candidate.roots.length)} | ${String(moved.modules.size)} | ${kb(bytes)} | ${kb(bytes * ratio)} | ${moved.families.join(', ') || '—'} |`)
  }
  const all = movedOf(allRoots)
  const allBytes = sumOwn(all.modules) + all.families.reduce((sum, family) => sum + (packageBytes.get(family) ?? 0), 0)
  md.push(`| **all ten together** | ${String(allRoots.length)} | ${String(all.modules.size)} | ${kb(allBytes)} | ${kb(allBytes * ratio)} | ${all.families.join(', ') || '—'} |`)
  md.push('', `Initial JS after all ten ≈ ${kb(bundle.totalBytes - allBytes)} KB min, ≈ ${kb((bundle.totalBytes - allBytes) * ratio)} KB gz (from ${kb(bundle.totalBytes)} / ${kb(jsGz)}).`)
  md.push('', 'Roots used:', ...candidates.map((candidate) => `- ${candidate.name}: ${candidate.roots.join(', ') || '(none found)'}`))
  fs.writeFileSync(path.join(audit, 'bundle.md'), `${md.join('\n')}\n`)
  console.log(md.join('\n'))
}

main()
