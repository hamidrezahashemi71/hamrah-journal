import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import Anthropic from '@anthropic-ai/sdk'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

import { areaOf } from '../../server/dev/ratchets/module-folders.ts'
import { ROOT, SCANNED_DIRECTORIES, sourceFilesUnder } from '../source-files.ts'
import { MANIFESTS } from './registry.ts'

/**
 * **Every outbound host is in a manifest** (C15; MOD-1, D-1058). Read through the TypeScript AST, so a comment never
 * counts:
 * - **the sites** — every product file (client, server, shared; tests, fixtures, test support and `server/dev/` out)
 *   that names the global `fetch` as a value or a type, or imports a network module, is in `OUTBOUND` below with what
 *   it reaches. A new one is red until it is classified here — and, if it leaves this computer, listed by its area's
 *   manifest;
 * - **the hosts** — every absolute `http(s)://` in a string, template head or JSX text names a loopback host, or a host
 *   the manifest of the file's area lists (`areaOf`, MOD-0's map: core is everything that is not a module's folder);
 * - **the SDK** — `@anthropic-ai/sdk` names no host in our code: it sends to its own default, read here with the
 *   environment's `ANTHROPIC_BASE_URL` cleared, and `claude.ts` passes it no `baseURL`.
 * Per area, the hosts found **equal** the manifest's `egress` — a host listed and no longer reached is red too.
 */
type Reach = { readonly reaches: 'loopback' } | { readonly reaches: 'hosts'; readonly hosts: readonly string[]; readonly how: 'literal' | 'sdk-default' }

const LOOPBACK: Reach = { reaches: 'loopback' }

const OUTBOUND: Readonly<Record<string, Reach>> = {
  // The page's own origin — relative paths only.
  'client/features/ai-chat/api.ts': LOOPBACK,
  'client/features/cards/images/api.ts': LOOPBACK,
  'client/features/sim/player/api.ts': LOOPBACK,
  'client/features/sim/simClock.ts': LOOPBACK,
  'client/features/sim-switch/api.ts': LOOPBACK,
  // The connector, at `HAMRAH_CONNECTOR_URL` (127.0.0.1:18813 by default).
  'server/terminal/bars-source.ts': LOOPBACK,
  'server/terminal/connector.ts': LOOPBACK,
  'server/terminal/live-source.ts': LOOPBACK,
  'server/terminal/quote-source.ts': LOOPBACK,
  'server/terminal/stop-files.ts': LOOPBACK,
  // The simulator's replay process and its supervisor, on 127.0.0.1.
  'server/sim/player/replay.ts': LOOPBACK,
  'server/sim/recording.ts': LOOPBACK,
  'server/sim/replay-process.ts': LOOPBACK,
  'server/sim/routes.ts': LOOPBACK,
  'server/sim/sim-time.ts': LOOPBACK,
  'server/sim/supervisor/hand-over.ts': LOOPBACK,
  'server/sim/supervisor/supervisor.ts': LOOPBACK,
  // A port probed before it is bound (`createServer`), and the release's facts: his journal's /api/health, the connector's port.
  'server/http/listen.ts': LOOPBACK,
  'server/deploy/facts.ts': LOOPBACK,
  // Off this computer.
  'server/live/telegram.ts': { reaches: 'hosts', hosts: ['api.telegram.org'], how: 'literal' },
  'server/ai/claude.ts': { reaches: 'hosts', hosts: ['api.anthropic.com'], how: 'sdk-default' },
}

const NETWORK_MODULES = new Set(['undici', 'node:http', 'http', 'node:https', 'https', 'node:net', 'net', 'node:tls', 'tls', 'node:dgram', 'dgram', 'ws', '@anthropic-ai/sdk'])
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost'])

const isProduct = (file: string): boolean =>
  !/\.test\.tsx?$/.test(file) && !/(^|\/)(fixtures?|test-support)(\/|-)/.test(file) && !file.startsWith('server/dev/')

const parse = (file: string): ts.SourceFile =>
  ts.createSourceFile(file, readFileSync(join(ROOT, file), 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)

/** `fetch` as the global — not a property's name (`app.fetch`, `{ fetch: … }`), not an import's own name. */
function namesGlobalFetch(node: ts.Identifier): boolean {
  const parent = node.parent
  if (ts.isPropertyAccessExpression(parent) && parent.name === node) return false
  if ((ts.isPropertyAssignment(parent) || ts.isPropertySignature(parent) || ts.isPropertyDeclaration(parent) || ts.isMethodDeclaration(parent)) && parent.name === node) return false
  return !ts.isImportSpecifier(parent) && !ts.isExportSpecifier(parent)
}

interface Scanned { readonly file: string; readonly outbound: boolean; readonly hosts: readonly string[] }

function scan(file: string): Scanned {
  let outbound = false
  const hosts: string[] = []
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier) && NETWORK_MODULES.has(node.moduleSpecifier.text)) outbound = true
    if (ts.isIdentifier(node) && node.text === 'fetch' && namesGlobalFetch(node)) outbound = true
    const text = ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) ? node.text : ts.isTemplateExpression(node) ? node.head.text : ts.isJsxText(node) ? node.text : null
    if (text !== null) for (const match of text.matchAll(/\bhttps?:\/\/([^/:\s'"`$?#]+)/g)) hosts.push(match[1] ?? '')
    ts.forEachChild(node, visit)
  }
  visit(parse(file))
  return { file, outbound, hosts }
}

const scanned = SCANNED_DIRECTORIES.flatMap((directory) => sourceFilesUnder(directory)).filter(isProduct).map(scan)

const reachedBy = (reach: Reach | undefined): readonly string[] => (reach?.reaches === 'hosts' ? reach.hosts : [])

// A whole-tree scan gets a whole-tree timeout — `no-absence-as-zero.test.ts` says why, with the measurement (PLAN-1).
describe('what the journal contacts (C15)', { timeout: 60_000 }, () => {
  it('lists every file that can open a connection — a new one is classified here first', () => {
    expect(scanned.filter((one) => one.outbound).map((one) => one.file).sort()).toEqual(Object.keys(OUTBOUND).sort())
  })

  it('names no host but loopback, or one its area’s manifest lists', () => {
    const egressOf = new Map<string, readonly string[]>(MANIFESTS.map((one) => [one.id, one.egress]))
    const strays = scanned.flatMap((one) => one.hosts
      .filter((host) => !LOOPBACK_HOSTS.has(host) && !(egressOf.get(areaOf(one.file)) ?? []).includes(host))
      .map((host) => `${one.file}: ${host}`))
    expect(strays).toEqual([])
    for (const [file, reach] of Object.entries(OUTBOUND)) {
      if (reach.reaches === 'hosts' && reach.how === 'literal') expect(scanned.find((one) => one.file === file)?.hosts, file).toEqual(expect.arrayContaining([...reach.hosts]))
    }
  })

  it('reads the SDK’s own host, and gives the SDK no address of ours', () => {
    const saved = process.env.ANTHROPIC_BASE_URL
    delete process.env.ANTHROPIC_BASE_URL
    try {
      expect(new URL(new Anthropic({ apiKey: 'test' }).baseURL).host).toBe('api.anthropic.com')
    } finally {
      if (saved !== undefined) process.env.ANTHROPIC_BASE_URL = saved
    }
    const keys: string[] = []
    const visit = (node: ts.Node): void => {
      if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'Anthropic') {
        for (const argument of node.arguments ?? []) if (ts.isObjectLiteralExpression(argument)) for (const property of argument.properties) keys.push(property.name?.getText() ?? '…')
      }
      ts.forEachChild(node, visit)
    }
    visit(parse('server/ai/claude.ts'))
    expect(keys.length).toBeGreaterThan(0)
    expect(keys).not.toContain('baseURL')
  })

  it('equals each manifest’s egress, area by area — and core reaches nothing off this computer', () => {
    for (const manifest of MANIFESTS) {
      const reached = Object.entries(OUTBOUND).filter(([file]) => areaOf(file) === manifest.id).flatMap(([, reach]) => reachedBy(reach))
      expect([...new Set(reached)].sort(), manifest.id).toEqual([...manifest.egress].sort())
    }
    expect(Object.entries(OUTBOUND).filter(([file, reach]) => areaOf(file) === 'core' && reachedBy(reach).length > 0).map(([file]) => file)).toEqual([])
  })
})
