import { tmpdir } from 'node:os'

import type { Hono } from 'hono'

import type { GuardStatus } from '../../shared/live-guard/status.ts'
import type { Theme } from '../../shared/theme.ts'
import type { Db } from '../db/connection.ts'
import { TIPS_PATH, tipRoutes } from '../http/tip-routes.ts'
import type { LoopPass } from '../live/mount.ts'
import { rotationHeld } from '../domain/tips/hold.ts'
import { soundFilesIn } from './chime.ts'
import { createTipMemory, openCountOf } from './memory.ts'
import { tipPalette, type TipPalette } from './palette.ts'
import { createTipPass } from './pass.ts'
import { createTipSettingsStore } from './settings-store.ts'
import { deskDoorOf, readTokenSheet, TIP_WINDOW_OFF, type DeskDoor, type TipWindow } from './window.ts'

/**
 * **The mentor's tips, wired** (MENTOR-1B) — one memory, one settings file, the routes and the rotation's pass, beside the
 * guard whose status says whether a position is open. Mounted whether the loop runs or not: a test journal looks and
 * answers as his does; only the window and the loop are his journal's alone.
 *
 * **And the journal's one desktop door** (EXEC-CANCEL-1, D-1090), built here from the window, the palette and the theme the
 * page last reported — off wherever the window is off. `server/live/mount.ts` shares it with every caller. Since
 * DESK-NOTIFY-1 (D-1095) also from the tips' `window_seconds` (a timed notice), this journal's origin (the one page a
 * press may open), the chime's file in the OS temp folder (never written where the window is off) and the tips' own
 * hold, with the guard's open-position count noted by the door itself — so the hold works with the rotation off.
 */
export function mountTips({ app, db, dataRoot, newId, afterWrite, window, language, status, origin }: {
  readonly app: Hono
  readonly db: Db
  readonly dataRoot: string
  readonly newId: () => string
  readonly afterWrite: () => void
  readonly window: TipWindow
  readonly language: () => 'fa' | 'en'
  readonly status: () => GuardStatus
  /** Where this journal is opened — a notice's press opens nothing else. */
  readonly origin: string
}): { readonly pass: LoopPass; readonly door: DeskDoor } {
  const store = createTipSettingsStore(dataRoot)
  const sheet = readTokenSheet()
  const memory = createTipMemory()
  const deps = { db, now: () => new Date(), newId, status, memory, settings: () => store.read() }
  const palette = (theme: Theme): TipPalette | null => (sheet === null ? null : tipPalette(sheet, theme))
  app.route(TIPS_PATH, tipRoutes({ ...deps, store }))
  return {
    pass: createTipPass({ ...deps, window, language, afterWrite, palette, report: console.error }),
    door: deskDoorOf({
      window, palette, theme: () => memory.theme(), language, report: console.error, seconds: () => store.read().window_seconds, origin,
      chime: window === TIP_WINDOW_OFF ? () => null : soundFilesIn(tmpdir(), console.error),
      held: (accountId, nowMs) => rotationHeld({ busyUntilMs: memory.busyUntilMs(), positionsChangedAtMs: memory.positions(accountId, openCountOf(status(), accountId), nowMs) }, nowMs),
    }),
  }
}
