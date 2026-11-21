import fs from 'node:fs'
import path from 'node:path'

import { serveStatic } from '@hono/node-server/serve-static'
import type { Context, Hono, Next } from 'hono'
import type { BlankEnv, BlankInput } from 'hono/types'

import { CSP_HEADER, pagePolicy, type PageOf } from '../../shared/security/csp.ts'

/**
 * **The built client, served by the same process that holds the journal** (13c, PHASE4 spec §6.1).
 *
 * In development Vite serves the client on its own port and proxies `/api` and `/media` here. For daily
 * use there is one process: `pnpm start` runs this server with `--client dist`, and the installed app
 * opens straight onto it. Nothing here runs under `pnpm dev`, which never passes the flag.
 *
 * The prefixes the API owns are skipped by name rather than left to fall through, so a file that happened
 * to sit at `dist/api/…` could never answer in the API's place — D-039's collision, in the other direction.
 *
 * **`no-cache` on everything.** The app is served over loopback, so a revalidation costs nothing, and the
 * one outcome worth refusing is him opening a stale build of his own journal after an update. The same
 * reasoning is why the service worker caches nothing (`client/public/sw.js`).
 *
 * Routing is by hash (`/#/accounts`), so the only document is `/` and no fallback to `index.html` is
 * needed; an unknown path stays a 404.
 */
export const API_PREFIXES = ['/api', '/media'] as const

export function ownedByApi(requestPath: string): boolean {
  return API_PREFIXES.some((prefix) => requestPath === prefix || requestPath.startsWith(`${prefix}/`))
}

/** Refuse to start on a folder that holds no build, rather than serving a blank 404 at the app's address. */
export function assertClientBuilt(clientRoot: string): void {
  if (!fs.existsSync(path.join(clientRoot, 'index.html'))) {
    throw new Error(`no built client at ${clientRoot} — run \`pnpm build\` first`)
  }
}

/**
 * **And every file it serves carries the page's policy** (SEC-1, D-1060; `shared/security/csp.ts`): only this origin's
 * own files, nothing evaluated from a string, framed by nothing (the simulator's page by his). A script or a stylesheet
 * ignores the header; the page and the service worker read it. Never sniffed: the request rule stamps every answer.
 */
export function serveClient<App extends Hono>(app: App, clientRoot: string, page: PageOf = 'WORK'): App {
  const files = serveStatic<BlankEnv>({ root: clientRoot })
  const policy = pagePolicy(page)

  // Typed by hand: inferred from `use`, or left to `Context`'s defaults, the context carries `any`.
  const client = async (c: Context<BlankEnv, string, BlankInput>, next: Next): Promise<Response | void> => {
    if (ownedByApi(c.req.path)) {
      await next()
      return
    }
    // Set before the file is read: `serveStatic`'s `onFound` runs after the response is built, and a
    // header set there never reaches it (seen red in `client.integration.test.ts`).
    c.header('Cache-Control', 'no-cache')
    c.header(CSP_HEADER, policy)
    return files(c, next)
  }
  app.use('*', client)
  return app
}
