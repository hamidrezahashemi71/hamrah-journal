import react from '@vitejs/plugin-react'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'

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

export default defineConfig({
  root: 'client',
  plugins: [react(), brandIcons()],
  resolve: {
    alias: {
      '@shared': fileURLToPath(new URL('./shared', import.meta.url)),
    },
  },
  server: {
    // Explicit IPv4 loopback, matching the API server. The default binds IPv6 only, which is a
    // needless source of "it works in the browser but not from a script" on this machine.
    host: '127.0.0.1',
    port: 5173,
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
