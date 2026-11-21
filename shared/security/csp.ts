/**
 * **The Content-Security-Policy of every answer the journal gives** (SEC-1, D-1060; threat model H5). One builder, three
 * policies, read by the server (`server/http/local-request.ts`, `client.ts`, `images.ts`, the simulator's page) and by
 * the development server (`vite.config.ts`), so the page every e2e run opens carries the policy the built page does.
 *
 * - **A page** (the built client, the simulator's page): only this origin's own files, nothing evaluated from a string.
 * - **A stored screenshot** (`/media`): an image and nothing else, sandboxed if opened on its own.
 * - **Every other answer** (JSON, text): nothing at all — it is never a page.
 *
 * Pure: no `process.env`, no file. What a page had to be allowed is said beside each source.
 */
export type PageOf = 'WORK' | 'SIM'

/** Any page this machine serves on any port — the simulator's journal is one, beside his. */
const LOOPBACK_PAGES = 'http://127.0.0.1:*'

type Directives = Readonly<Record<string, readonly string[]>>

const serialize = (directives: Directives): string =>
  Object.entries(directives).map(([name, sources]) => [name, ...sources].join(' ')).join('; ')

function pageDirectives(page: PageOf): Record<string, readonly string[]> {
  return {
    'default-src': ["'self'"],
    'script-src': ["'self'"],
    // Radix Select renders a `<style>` of its own, and react-remove-scroll writes one at run time with computed values
    // (an open select or menu locks the page's scroll); no nonce reaches either. Scripts stay strict.
    'style-src': ["'self'", "'unsafe-inline'"],
    // A pasted or picked screenshot is shown from a `blob:` URL before it is saved (`useStagedImages.ts`).
    'img-src': ["'self'", 'blob:'],
    'font-src': ["'self'"],
    'connect-src': ["'self'"],
    // The simulator's page, inside his own window (`SimShell.tsx`) — a journal on another loopback port.
    'frame-src': [LOOPBACK_PAGES],
    // `/sw.js` (`client/app/service-worker.ts`) — it caches nothing and handles no request.
    'worker-src': ["'self'"],
    'manifest-src': ["'self'"],
    'object-src': ["'none'"],
    'base-uri': ["'none'"],
    'form-action': ["'self'"],
    // His page is framed by nothing; the simulator's page by his, on its own port.
    'frame-ancestors': page === 'SIM' ? [LOOPBACK_PAGES] : ["'none'"],
  }
}

/** The policy of a page the journal serves. */
export function pagePolicy(page: PageOf): string {
  return serialize(pageDirectives(page))
}

/**
 * **The same page under the development server** — only what Vite itself adds: the React refresh preamble, an inline
 * module script allowed by its own hash and nothing else (`vite.config.ts` hashes `@vitejs/plugin-react`'s text), the
 * hot-reload socket, and — when asked for (`HAMRAH_CSP_REPORTS=1`) — where a browser sends a report.
 */
export interface DevAllowances {
  readonly scriptHashes: readonly string[]
  readonly reportUri: string | null
}

export function devPagePolicy(page: PageOf, dev: DevAllowances): string {
  const directives = pageDirectives(page)
  return serialize({
    ...directives,
    'script-src': [...(directives['script-src'] ?? []), ...dev.scriptHashes.map((hash) => `'sha256-${hash}'`)],
    'connect-src': [...(directives['connect-src'] ?? []), 'ws://127.0.0.1:*'],
    ...(dev.reportUri === null ? {} : { 'report-uri': [dev.reportUri] }),
  })
}

/**
 * A stored screenshot. As an `<img>` the header is not read; opened on its own it is a sandboxed document that may show
 * one image (the browser's viewer styles it inline). The type served is the stored extension's (`images.ts`), never
 * sniffed (`nosniff`, H6).
 */
export const MEDIA_POLICY = serialize({
  'default-src': ["'none'"],
  'img-src': ["'self'"],
  'style-src': ["'unsafe-inline'"],
  sandbox: [],
  'frame-ancestors': ["'none'"],
})

/** Every other answer — JSON, text, a refusal: never a page, never framed. */
export const ANSWER_POLICY = serialize({ 'default-src': ["'none'"], 'frame-ancestors': ["'none'"] })

export const CSP_HEADER = 'Content-Security-Policy'
export const CSP_REPORT_ONLY_HEADER = 'Content-Security-Policy-Report-Only'
export const NOSNIFF = ['X-Content-Type-Options', 'nosniff'] as const
