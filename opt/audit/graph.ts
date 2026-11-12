import fs from 'node:fs'
import path from 'node:path'

import { OPT_OUT } from '../lib/harness.ts'

/**
 * **OPT-0 §4 — the import graph, from dependency-cruiser's JSON** (`opt/depcruise.json`; tests, fixtures and test
 * support excluded). Prints and writes `opt/out/audit/graph.md`: violations per rule, cycles, the 20 highest fan-in and
 * fan-out modules (runtime imports; type-only edges counted apart), unresolved imports, cross-feature pairs.
 *
 *     pnpm --package=dependency-cruiser@18.7.0 --package=typescript@5.9.3 dlx depcruise --config opt/depcruise.json \
 *       --output-type json client server shared > opt/out/audit/depcruise.json
 *     node opt/audit/graph.ts
 */

interface Dependency {
  readonly resolved: string
  readonly couldNotResolve: boolean
  readonly dependencyTypes: readonly string[]
  readonly circular?: boolean
  readonly cycle?: readonly { readonly name: string }[]
}
interface Module { readonly source: string; readonly dependencies: readonly Dependency[] }
interface Violation { readonly from: string; readonly to: string; readonly rule: { readonly name: string }; readonly cycle?: readonly { readonly name: string }[] }
interface Report { readonly modules: readonly Module[]; readonly summary: { readonly violations: readonly Violation[] } }

const isTypeOnly = (dependency: Dependency): boolean => dependency.dependencyTypes.includes('type-only')
const featureOf = (file: string): string | null => /^client\/features\/([^/]+)\//.exec(file)?.[1] ?? null

function main(): void {
  const report = JSON.parse(fs.readFileSync(path.join(OPT_OUT, 'audit', 'depcruise.json'), 'utf8')) as Report
  const own = report.modules.filter((module) => /^(client|server|shared)\//.test(module.source))
  const fanIn = new Map<string, { runtime: number; types: number }>()
  const unresolved: string[] = []
  for (const module of own) {
    for (const dependency of module.dependencies) {
      if (dependency.couldNotResolve) unresolved.push(`${module.source} → ${dependency.resolved}`)
      if (!/^(client|server|shared)\//.test(dependency.resolved)) continue
      const entry = fanIn.get(dependency.resolved) ?? { runtime: 0, types: 0 }
      if (isTypeOnly(dependency)) entry.types += 1
      else entry.runtime += 1
      fanIn.set(dependency.resolved, entry)
    }
  }
  const fanOut = own.map((module) => {
    const local = module.dependencies.filter((dependency) => /^(client|server|shared)\//.test(dependency.resolved))
    return { source: module.source, runtime: local.filter((dependency) => !isTypeOnly(dependency)).length, types: local.filter(isTypeOnly).length }
  })

  const byRule = new Map<string, Violation[]>()
  for (const violation of report.summary.violations) {
    const list = byRule.get(violation.rule.name) ?? []
    list.push(violation)
    byRule.set(violation.rule.name, list)
  }
  const typeOnlyEdge = new Set<string>()
  for (const module of own) for (const dependency of module.dependencies) if (isTypeOnly(dependency)) typeOnlyEdge.add(`${module.source}→${dependency.resolved}`)

  const pairs = new Map<string, number>()
  for (const violation of byRule.get('feature-imports-other-feature') ?? []) {
    const key = `${featureOf(violation.from) ?? '?'} → ${featureOf(violation.to) ?? '?'}`
    pairs.set(key, (pairs.get(key) ?? 0) + 1)
  }
  const cycles = new Set<string>()
  for (const violation of byRule.get('no-circular') ?? []) cycles.add([violation.from, ...(violation.cycle ?? []).map((step) => step.name)].join(' → '))

  const md: string[] = [`${String(own.length)} modules of client/server/shared (tests excluded); ${String(unresolved.length)} unresolved imports.`, '']
  md.push('| rule | edges | of which type-only |', '|---|--:|--:|')
  for (const [rule, list] of [...byRule.entries()].sort((a, b) => b[1].length - a[1].length)) {
    md.push(`| ${rule} | ${String(list.length)} | ${String(list.filter((violation) => typeOnlyEdge.has(`${violation.from}→${violation.to}`)).length)} |`)
  }
  for (const rule of ['shared-imports-client-or-server', 'client-imports-server-at-runtime', 'server-imports-client', 'domain-imports-http', 'domain-imports-repository-or-db', 'domain-imports-io', 'repository-imports-http-or-domain', 'db-imports-upward', 'app-imports-feature', 'design-imports-feature']) {
    const list = byRule.get(rule) ?? []
    if (list.length === 0) continue
    md.push('', `**${rule}** (${String(list.length)}):`, '')
    for (const violation of list.slice(0, 40)) md.push(`- ${violation.from} → ${violation.to}${typeOnlyEdge.has(`${violation.from}→${violation.to}`) ? ' (type-only)' : ''}`)
    if (list.length > 40) md.push(`- … ${String(list.length - 40)} more`)
  }
  md.push('', `**Cycles** (${String(cycles.size)} distinct):`, '', ...[...cycles].slice(0, 30).map((cycle) => `- ${cycle}`))
  md.push('', '| top fan-in (runtime) | runtime | type-only |', '|---|--:|--:|')
  for (const [source, count] of [...fanIn.entries()].sort((a, b) => b[1].runtime - a[1].runtime).slice(0, 20)) md.push(`| ${source} | ${String(count.runtime)} | ${String(count.types)} |`)
  md.push('', '| top fan-out (runtime) | runtime | type-only |', '|---|--:|--:|')
  for (const row of fanOut.sort((a, b) => b.runtime - a.runtime).slice(0, 20)) md.push(`| ${row.source} | ${String(row.runtime)} | ${String(row.types)} |`)
  md.push('', '| cross-feature pair (importer → imported) | edges |', '|---|--:|')
  for (const [pair, count] of [...pairs.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30)) md.push(`| ${pair} | ${String(count)} |`)
  md.push('', `Unresolved: ${unresolved.slice(0, 20).join('; ') || 'none'}`)
  fs.writeFileSync(path.join(OPT_OUT, 'audit', 'graph.md'), `${md.join('\n')}\n`)
  console.log(md.join('\n'))
}

main()
