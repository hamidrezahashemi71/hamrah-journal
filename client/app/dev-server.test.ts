import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

/**
 * A guard for a bug that nothing else in this repo could catch.
 *
 * The dev server proxies every URL beginning with `/api` to the backend. Vite serves client
 * modules at their path relative to the client root, so a source file at `client/api/client.ts`
 * is requested as `/api/client.ts` — which the proxy dutifully forwards to a backend that has no
 * such route. The result is a 404, a blank page, and nothing else: it typechecks, it lints, every
 * unit and integration test passes, and a production build hides it entirely because the import
 * is inlined at bundle time. It only breaks in dev, which is the only place the app is used.
 *
 * So the rule is mechanical: no client source may sit at a path the proxy would swallow.
 */

const CLIENT_ROOT = fileURLToPath(new URL('..', import.meta.url))
const VITE_CONFIG = fileURLToPath(new URL('../../vite.config.ts', import.meta.url))

/** The prefixes vite.config.ts proxies, read from the config rather than duplicated here. */
function proxiedPrefixes(): string[] {
  const config = fs.readFileSync(VITE_CONFIG, 'utf8')
  const proxyBlock = /proxy:\s*\{([\s\S]*?)\}/.exec(config)?.[1] ?? ''
  return [...proxyBlock.matchAll(/['"](\/[\w-]+)['"]\s*:/g)].map((match) => match[1] ?? '')
}

describe('client sources never collide with a dev-server proxy prefix', () => {
  const prefixes = proxiedPrefixes()

  /**
   * Naming the prefixes is the point of this case, not decoration.
   *
   * The `it.each` below generalises over whatever the config happens to say, so on its own it
   * would go quietly green if a prefix were dropped from `vite.config.ts` — a guard that shrinks
   * to fit is D-039 wearing a new hat. Listing them here means removing one has to be a
   * deliberate edit in two places.
   */
  it('found the proxy configuration, so this test is actually checking something', () => {
    expect(prefixes).toEqual(['/api', '/media'])
  })

  it.each(proxiedPrefixes())(
    'has no top-level client directory that the %s proxy would swallow',
    (prefix) => {
      const collidingDirectory = path.join(CLIENT_ROOT, prefix.replace(/^\//, ''))
      expect(
        fs.existsSync(collidingDirectory),
        `client${prefix}/ exists — every module in it would be proxied to the API and 404 in dev`,
      ).toBe(false)
    },
  )

  it('has no top-level client file that would be swallowed either', () => {
    const names = fs.readdirSync(CLIENT_ROOT).map((entry) => `/${entry.replace(/\.\w+$/, '')}`)
    for (const prefix of prefixes) {
      expect(names).not.toContain(prefix)
    }
  })
})
