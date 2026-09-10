import { hc } from 'hono/client'

import type { AppType } from '../../server/http/app.ts'

/**
 * The typed API client. This is what D-007 bought instead of tRPC: `AppType` is the real shape of
 * the real routes, so renaming a route or changing a response field breaks the *client* build.
 * There is no hand-written API type to drift.
 *
 * This is a type-only import of the server — no server code is bundled.
 *
 * It lives in `app/` rather than a `client/api/` folder on purpose: the dev server proxies
 * everything under `/api` to the backend, so a module at `client/api/client.ts` is requested as
 * `/api/client.ts`, gets proxied, and 404s. A blank page with one 404 in the console, in dev
 * only — a build inlines the import and hides it. See ARCHITECTURE.md D-039.
 */
export const api = hc<AppType>('/')

export type Api = typeof api
