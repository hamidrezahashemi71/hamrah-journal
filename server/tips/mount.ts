import type { Hono } from 'hono'

import type { GuardStatus } from '../../shared/live-guard/status.ts'
import type { Theme } from '../../shared/theme.ts'
import type { Db } from '../db/connection.ts'
import { TIPS_PATH, tipRoutes } from '../http/tip-routes.ts'
import type { LoopPass } from '../live/mount.ts'
import { createTipMemory } from './memory.ts'
import { tipPalette, type TipPalette } from './palette.ts'
import { createTipPass } from './pass.ts'
import { createTipSettingsStore } from './settings-store.ts'
import { deskDoorOf, readTokenSheet, type DeskDoor, type TipWindow } from './window.ts'

/**
 * **The mentor's tips, wired** (MENTOR-1B) — one memory, one settings file, the routes and the rotation's pass, beside the
 * guard whose status says whether a position is open. Mounted whether the loop runs or not: a test journal looks and
 * answers as his does; only the window and the loop are his journal's alone.
 *
 * **And the journal's one desktop door** (EXEC-CANCEL-1, D-1090), built here from the window, the palette and the theme the
 * page last reported — off wherever the window is off. `server/live/mount.ts` shares it with every caller.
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
}): { readonly pass: LoopPass; readonly door: DeskDoor } {
  const store = createTipSettingsStore(dataRoot)
  const sheet = readTokenSheet()
  const memory = createTipMemory()
  const deps = { db, now: () => new Date(), newId, status, memory, settings: () => store.read() }
  const palette = (theme: Theme): TipPalette | null => (sheet === null ? null : tipPalette(sheet, theme))
  app.route(TIPS_PATH, tipRoutes({ ...deps, store }))
  return {
    pass: createTipPass({ ...deps, window, language, afterWrite, palette, report: console.error }),
    door: deskDoorOf(window, palette, () => memory.theme(), language, console.error),
  }
}
