import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

/**
 * The client dev server. `/api` and `/media` are proxied to the Hono server so the browser talks
 * to one origin and the typed client can use plain relative paths.
 *
 * **Every prefix added here shadows a client source path** — a module at `client/<prefix>/x.ts`
 * would be requested as `/<prefix>/x.ts` and forwarded to the API instead of served. That cost a
 * blank page once (D-039); `client/app/dev-server.test.ts` reads this block and fails if any
 * client path collides, so the guard grows with the list rather than being remembered.
 */
export default defineConfig({
  root: 'client',
  plugins: [react()],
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
      '/api': 'http://127.0.0.1:8787',
      // The stored screenshots. Day 8 — see the note above before adding a third.
      '/media': 'http://127.0.0.1:8787',
    },
  },
  build: {
    outDir: '../dist',
    emptyOutDir: true,
  },
})
