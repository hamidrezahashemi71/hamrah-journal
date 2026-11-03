import type { Hono } from 'hono'

import type { GuardStatus } from '../../shared/live-guard/status.ts'
import type { Db } from '../db/connection.ts'
import { TIPS_PATH, tipRoutes } from '../http/tip-routes.ts'
import type { LoopPass } from '../live/mount.ts'
import { createTipMemory } from './memory.ts'
import { tipPalette } from './palette.ts'
import { createTipPass } from './pass.ts'
import { createTipSettingsStore } from './settings-store.ts'
import { readTokenSheet, type TipWindow } from './window.ts'

/**
 * **The mentor's tips, wired** (MENTOR-1B) — one memory, one settings file, the routes and the rotation's pass, beside the
 * guard whose status says whether a position is open. Mounted whether the loop runs or not: a test journal looks and
 * answers as his does; only the window and the loop are his journal's alone.
 */
export function mountTips({ app, db, dataRoot, newId, afterWrite, window, language, status }: {
  readonly app: Hono
  readonly db: Db
  readonly dataRoot: string
  readonly newId: () => string
  readonly afterWrite: () => void
  readonly window: TipWindow
  readonly language: () => 'fa' | 'en'
  readonly status: () => GuardStatus
}): LoopPass {
  const store = createTipSettingsStore(dataRoot)
  const sheet = readTokenSheet()
  const deps = { db, now: () => new Date(), newId, status, memory: createTipMemory(), settings: () => store.read() }
  app.route(TIPS_PATH, tipRoutes({ ...deps, store }))
  return createTipPass({ ...deps, window, language, afterWrite, palette: (theme) => (sheet === null ? null : tipPalette(sheet, theme)), report: console.error })
}
