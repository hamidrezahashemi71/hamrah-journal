import { describe, expect, it } from 'vitest'

import { ANSWER_POLICY, devPagePolicy, MEDIA_POLICY, pagePolicy } from './csp.ts'

/**
 * **What every policy must hold, and what a page may never be allowed** (SEC-1, D-1060; ASVS 5.0 V3.4.3, V3.4.6). A
 * source added to make something work is a decision with its reason beside it in `csp.ts`; this is what no such
 * decision may undo.
 */
const directivesOf = (policy: string): Map<string, string[]> =>
  new Map(policy.split(';').map((part) => part.trim().split(/\s+/)).map(([name = '', ...sources]) => [name, sources]))

const DEV = devPagePolicy('WORK', { scriptHashes: ['abc='], reportUri: '/__csp-report' })
const EVERY = [pagePolicy('WORK'), pagePolicy('SIM'), DEV, devPagePolicy('SIM', { scriptHashes: [], reportUri: null }), MEDIA_POLICY, ANSWER_POLICY]

describe('every policy', () => {
  it.each(EVERY.map((policy) => [policy]))('never evaluates a string, never takes an inline script, always says who may frame it: %s', (policy) => {
    const directives = directivesOf(policy)
    expect(policy).not.toContain("'unsafe-eval'")
    expect(directives.get('script-src') ?? []).not.toContain("'unsafe-inline'")
    expect(directives.get('script-src') ?? []).not.toContain('*')
    expect(directives.has('frame-ancestors')).toBe(true)
  })
})

describe('a page', () => {
  it.each([[pagePolicy('WORK')], [pagePolicy('SIM')], [DEV]])('holds object-src and base-uri at none: %s', (policy) => {
    const directives = directivesOf(policy)
    expect(directives.get('object-src')).toEqual(["'none'"])
    expect(directives.get('base-uri')).toEqual(["'none'"])
    expect(directives.get('default-src')).toEqual(["'self'"])
  })

  it('his is framed by nothing; the simulator’s only by a page of this machine', () => {
    expect(directivesOf(pagePolicy('WORK')).get('frame-ancestors')).toEqual(["'none'"])
    expect(directivesOf(pagePolicy('SIM')).get('frame-ancestors')).toEqual(['http://127.0.0.1:*'])
  })

  it('under the development server, only what Vite adds: a hashed preamble, the reload socket, a report address', () => {
    const built = directivesOf(pagePolicy('WORK'))
    const dev = directivesOf(DEV)
    expect(dev.get('script-src')).toEqual([...(built.get('script-src') ?? []), "'sha256-abc='"])
    expect(dev.get('connect-src')).toEqual([...(built.get('connect-src') ?? []), 'ws://127.0.0.1:*'])
    expect(dev.get('report-uri')).toEqual(['/__csp-report'])
    for (const name of built.keys()) if (!['script-src', 'connect-src'].includes(name)) expect(dev.get(name)).toEqual(built.get(name))
  })
})

describe('a stored screenshot, and every other answer', () => {
  it('a screenshot opened on its own is a sandboxed image', () => {
    const directives = directivesOf(MEDIA_POLICY)
    expect(directives.get('default-src')).toEqual(["'none'"])
    expect(directives.has('sandbox')).toBe(true)
  })

  it('anything else is never a page', () => {
    expect(ANSWER_POLICY).toBe("default-src 'none'; frame-ancestors 'none'")
  })
})
