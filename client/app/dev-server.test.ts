import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { DEFAULT_WEB_PORT, shardEnv, testShard } from '../../server/dev/test-ports.ts'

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
const SERVER_MAIN = fileURLToPath(new URL('../../server/main.ts', import.meta.url))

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

/**
 * **The dev server's own port, which a sharded e2e run moves.**
 *
 * `vite.config.ts` cannot import `server/dev/test-ports.ts`: Vite loads its config before any alias or
 * path mapping exists, and this one deliberately has no dependency on the server tree. `server/main.ts`
 * could, but should not — production code does not depend on the test harness. So the default is a
 * literal in three files, and this is what keeps them equal.
 *
 * Why it matters more than a tidy constant. Six specs seed a language preference into
 * `storageState` for a specific **origin**, and an origin is a port. Move Vite to 5174 while
 * `WEB_ORIGIN` still says 5173 and the preference is written for a site the browser never visits: the
 * app comes up in its default language, and a dozen specs fail on missing English text with nothing
 * mentioning a port. That is D-039's shape again — a mismatch between what the harness configured and
 * what it was actually talking to — so it gets the same treatment, a test rather than a comment.
 */
describe('the dev server port is the one the test harness computes', () => {
  /**
   * Three files carry the literal, because neither of the first two may import the third: Vite loads
   * its config before any alias exists, and `server/main.ts` is production code that has no business
   * depending on the test harness. So the literal is duplicated on purpose and checked here.
   */
  it.each([
    ['vite.config.ts', VITE_CONFIG, /process\.env\.HAMRAH_WEB_PORT \?\? (\d+)/],
    ['server/main.ts', SERVER_MAIN, /process\.env\.HAMRAH_WEB_PORT \?\? '(\d+)'/],
  ])('%s reads HAMRAH_WEB_PORT with the same literal default', (_name, file, pattern) => {
    const configured = pattern.exec(fs.readFileSync(file, 'utf8'))?.[1]

    expect(configured, 'this file no longer reads HAMRAH_WEB_PORT with a literal default').toBeDefined()
    expect(Number(configured)).toBe(DEFAULT_WEB_PORT)
  })

  it('reads the same variable name the harness sets', () => {
    expect(shardEnv(testShard(1, 4))).toHaveProperty('HAMRAH_WEB_PORT')
  })
})
