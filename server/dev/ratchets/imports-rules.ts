import type { ICruiseOptions, IRegularForbiddenRuleType } from 'dependency-cruiser'

import { modulePathPattern, notCorePathPattern } from './module-folders.ts'

/**
 * **The five import rules the gate holds as a ratchet** (MOD-0, D-1054; `specs\HAMRAH_MODULES_SPEC_v0.1.md` §5 C11 and
 * C13; CLAUDE.md rule 8). Each is a dependency-cruiser `forbidden` rule; which of its hits fail the gate is decided by
 * `imports-ratchet.ts` against the recorded baseline, never by the severity here.
 *
 * - `feature-past-index` (C11): a feature imports another feature only through its `index.ts`. Type-only imports
 *   count — a type reached past the door couples as much as a value does.
 * - `server-imports-client`: the server never reads the client's files.
 * - `repository-imports-upward` (rule 8): the repository calls down only — never the domain or http layers.
 * - `no-circular`: every edge of every cycle.
 * - `core-imports-module` (C13, his plan-mode ruling Q1): core never imports a module (`module-folders.ts`).
 */
export const RULE_NAMES = ['feature-past-index', 'server-imports-client', 'repository-imports-upward', 'no-circular', 'core-imports-module'] as const
export type RuleName = (typeof RULE_NAMES)[number]

/** What is cruised: the three source trees, as `shared/source-files.ts` names them. */
export const CRUISED = ['client', 'server', 'shared'] as const

/** Tests, fixtures and test support are not the product's graph (as OPT-0's `opt/depcruise.json`). */
const EXCLUDE = '^(opt/out|dist)/|\\.test\\.tsx?$|^server/test-support/|^(client|server|shared)/.*/fixtures?[-/]'

export function forbiddenRules(): IRegularForbiddenRuleType[] {
  const rule = (name: RuleName, from: IRegularForbiddenRuleType['from'], to: IRegularForbiddenRuleType['to']): IRegularForbiddenRuleType =>
    ({ name, severity: 'error', from, to })
  return [
    rule('feature-past-index',
      { path: '^client/features/([^/]+)/' },
      { path: '^client/features/', pathNot: '^client/features/($1/|[^/]+/index\\.tsx?$)' }),
    rule('server-imports-client', { path: '^server/' }, { path: '^client/' }),
    rule('repository-imports-upward', { path: '^server/repository/' }, { path: '^server/(http|domain)/' }),
    rule('no-circular', {}, { circular: true }),
    rule('core-imports-module',
      { path: '^(client|server|shared)/', pathNot: notCorePathPattern() },
      { path: modulePathPattern() }),
  ]
}

/** OPT-0's tsconfig for the cruise (`opt/depcruise.json`): the client's, whose `.ts`-extension imports every tree shares. */
export const TS_CONFIG = 'tsconfig.client.json'

/**
 * The cruise's options — OPT-0's, which measured the same tree on 2026-11-12, with the rules above. Through the API the
 * options sit beside `ruleSet` (a config file nests them in it; the CLI lifts them out before it calls `cruise`).
 */
export function cruiseOptions(): ICruiseOptions {
  return {
    validate: true,
    ruleSet: { forbidden: forbiddenRules() },
    doNotFollow: { path: 'node_modules' },
    exclude: { path: EXCLUDE },
    tsConfig: { fileName: TS_CONFIG },
    tsPreCompilationDeps: true,
    combinedDependencies: false,
    moduleSystems: ['es6'],
    enhancedResolveOptions: { extensions: ['.ts', '.tsx', '.js', '.json'] },
  }
}
