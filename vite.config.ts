import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'

import { CLIENT_BUILD_FILE, readGitCommit } from './server/build-id.ts'
import { CSP_HEADER, CSP_REPORT_ONLY_HEADER, devPagePolicy, NOSNIFF, type PageOf } from './shared/security/csp.ts'
import { nowIsoWithOffset } from './shared/time.ts'

/**
 * **The icons stay in `brand/` and nowhere else** (13c). Served at the site root in dev, written to the
 * root of `dist/` at build — the paths `manifest.webmanifest` and `index.html` name. A copy in
 * `client/public/` would be a second set to drift from the first.
 */
export const BRAND_FILES = ['favicon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'] as const

function brandIcons(): Plugin {
  const source = (name: string) => fileURLToPath(new URL(`./brand/${name}`, import.meta.url))
  return {
    name: 'hamrah-brand-icons',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const name = BRAND_FILES.find((file) => request.url === `/${file}`)
        if (name === undefined) { next(); return }
        response.setHeader('Content-Type', name.endsWith('.svg') ? 'image/svg+xml' : 'image/png')
        response.end(fs.readFileSync(source(name)))
      })
    },
    generateBundle() {
      for (const name of BRAND_FILES) {
        this.emitFile({ type: 'asset', fileName: name, source: fs.readFileSync(source(name)) })
      }
    },
  }
}

/**
 * **`dist/build.json` — which commit this client was built from, and when** (D-308). The server serving
 * `dist/` reports it on `/api/health`, so "is the new code live?" is one request, not an inference from
 * file times. Same reader as the server's own `commit` (`server/build-id.ts`): file reads, no subprocess.
 */
function buildIdentity(): Plugin {
  return {
    name: 'hamrah-build-identity',
    apply: 'build',
    generateBundle() {
      const repoRoot = fileURLToPath(new URL('.', import.meta.url))
      const build = { commit: readGitCommit(repoRoot), built_at: nowIsoWithOffset(new Date()) }
      this.emitFile({ type: 'asset', fileName: CLIENT_BUILD_FILE, source: `${JSON.stringify(build, null, 2)}
` })
    },
  }
}

/**
 * **The page under Vite carries the built page's policy** (SEC-1, D-1060; `shared/security/csp.ts`) — every e2e run
 * opens the page here, so this is where "the app passes its policy" is seen. Only what Vite itself adds is allowed on
 * top: the React refresh preamble, an inline script allowed by its own hash (from the plugin's own text, so an upgrade
 * follows), and the reload socket.
 *
 * Two switches, development only: `HAMRAH_CSP=report-only` sends the policy as `…-Report-Only` (the browser reports and
 * blocks nothing); `HAMRAH_CSP_REPORTS=1` names `/__csp-report`, answered here by appending each report to
 * `<HAMRAH_DATA_ROOT>/csp-reports.jsonl` — one file per e2e shard, read by hand. Neither reaches a build.
 */
export const PAGE_POLICY_PLUGIN = 'hamrah-page-policy'
const CSP_REPORT_PATH = '/__csp-report'

export function pagePolicyHeaders(page: PageOf): Plugin {
  const preamble = react.preambleCode.replace('__BASE__', '/')
  const reports = process.env.HAMRAH_CSP_REPORTS === '1'
  const header = process.env.HAMRAH_CSP === 'report-only' ? CSP_REPORT_ONLY_HEADER : CSP_HEADER
  const policy = devPagePolicy(page, {
    scriptHashes: [createHash('sha256').update(preamble).digest('base64')],
    reportUri: reports ? CSP_REPORT_PATH : null,
  })
  const reportFile = path.join(process.env.HAMRAH_DATA_ROOT ?? '.', 'csp-reports.jsonl')
  return {
    name: PAGE_POLICY_PLUGIN,
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (reports && request.method === 'POST' && request.url === CSP_REPORT_PATH) {
          const chunks: Buffer[] = []
          request.on('data', (chunk: Buffer) => { chunks.push(chunk) })
          request.on('end', () => {
            fs.appendFileSync(reportFile, `${Buffer.concat(chunks).toString('utf8').replace(/\s+/g, ' ')}\n`)
            response.statusCode = 204
            response.end()
          })
          return
        }
        response.setHeader(header, policy)
        response.setHeader(NOSNIFF[0], NOSNIFF[1])
        next()
      })
    },
  }
}

/**
 * The client dev server. `/api` and `/media` are proxied to the Hono server so the browser talks
 * to one origin and the typed client can use plain relative paths.
 *
 * **Every prefix added here shadows a client source path** — a module at `client/<prefix>/x.ts`
 * would be requested as `/<prefix>/x.ts` and forwarded to the API instead of served. That cost a
 * blank page once (D-039); `client/app/dev-server.test.ts` reads this block and fails if any
 * client path collides, so the guard grows with the list rather than being remembered.
 */
/**
 * Where the API lives — from `PORT`, the same variable `server/main.ts` reads.
 *
 * It was the literal `8787`, and that was the hole in D-055. Playwright sets `HAMRAH_DATA_ROOT` so
 * the e2e run gets its own database, and `reuseExistingServer: false` so it never reuses a running
 * dev server — but that check only covers **Vite's** URL. The API is a second process on a second
 * port, and a stale `node --watch server/main.ts` from an earlier session keeps 8787. The new one
 * could not bind, this proxy forwarded to the old one, and every e2e write landed in the **real**
 * journal. It had put 71 accounts there before anyone looked.
 *
 * Reading the port here lets the e2e run take a port of its own, so the two cannot meet.
 */
const API_PORT = process.env.PORT ?? '8787'
const API_ORIGIN = `http://127.0.0.1:${API_PORT}`

/**
 * **And the port this dev server itself listens on, for the same reason** (sharded e2e).
 *
 * `PORT` gave the e2e run an API of its own; this gives it a *client* of its own. The suite now runs as
 * four independent Playwright processes at once, each needing both. The default is unchanged, so
 * `pnpm dev` is exactly where it has always been.
 *
 * `server/dev/test-ports.ts` owns the numbers and `DEFAULT_WEB_PORT` there must equal the literal
 * below; `client/app/dev-server.test.ts` reads this file and asserts that it does, because two
 * defaults that drift apart would put a shard's browser on one port and its `storageState` on another
 * — which fails as a wrong *locale*, nowhere near the cause.
 */
const WEB_PORT = Number(process.env.HAMRAH_WEB_PORT ?? 5173)

export default defineConfig({
  root: 'client',
  plugins: [react(), brandIcons(), buildIdentity(), pagePolicyHeaders('WORK')],
  // The commit this page was built from, baked into the bundle: «گفت‌وگو» compares it with `/api/health`'s, and says
  // when the server is older than the page (AI-1B item 00, D-804). Read at the build's (or the dev server's) start.
  define: { __HAMRAH_PAGE_COMMIT__: JSON.stringify(readGitCommit(fileURLToPath(new URL('.', import.meta.url)))) },
  resolve: {
    alias: {
      '@shared': fileURLToPath(new URL('./shared', import.meta.url)),
    },
  },
  server: {
    // Explicit IPv4 loopback, matching the API server. The default binds IPv6 only, which is a
    // needless source of "it works in the browser but not from a script" on this machine.
    host: '127.0.0.1',
    port: WEB_PORT,
    // Still strict: a shard whose client quietly moved to 5174 would be answered by its neighbour.
    strictPort: true,
    proxy: {
      '/api': API_ORIGIN,
      // The stored screenshots. Day 8 — see the note above before adding a third.
      '/media': API_ORIGIN,
    },
  },
  build: {
    outDir: '../dist',
    emptyOutDir: true,
  },
})
