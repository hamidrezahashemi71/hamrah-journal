import { hc } from 'hono/client'

import type { AppType } from '../../server/http/app.ts'

/**
 * The typed API client. This is what D-007 bought instead of tRPC: `AppType` is the real shape of
 * the real routes, so renaming a route or changing a response field breaks the *client* build.
 * There is no hand-written API type to drift.
 *
 * This is a type-only import of the server — no server code is bundled.
 */
export const api = hc<AppType>('/')

export type Api = typeof api
