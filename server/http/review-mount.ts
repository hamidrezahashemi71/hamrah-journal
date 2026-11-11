import type { Hono } from 'hono'

import { localDay } from '../../shared/time.ts'
import { folderOpenerFor } from '../export/open-folder.ts'
import { folderPickerFor } from '../export/pick-folder.ts'
import { mountDayReview, type DayReviewDeps } from './day-review-routes.ts'
import { mountStats } from './stats-routes.ts'

export interface ReviewMountDeps extends Omit<DayReviewDeps, 'openFolder'> {
  /** The journal's file, which the statistics read on a read-only connection of their own (D-898). */
  readonly dbFile: string
  /** The environment the two Windows doors are decided by: none opens in a run with `HAMRAH_DATA_ROOT` (D-544, D-899). */
  readonly env: NodeJS.ProcessEnv
  /** The journal's data folder, which the statistics' CSV export refuses to write into. */
  readonly dataRoot: string
}

/**
 * **The day review and the statistics, mounted together** (STATS-1A, D-898) — one line for both in the start's composition
 * (`start/journal.ts`; written for `main.ts` at its length ceiling). The day review's mount is unchanged; the statistics
 * share its export deps.
 */
export function mountReview(app: Hono, deps: ReviewMountDeps): void {
  const { env, ...rest } = deps
  mountDayReview(app, { ...rest, openFolder: folderOpenerFor(env) })
  mountStats(app, { ...rest, pickFolder: folderPickerFor(env), today: () => localDay() })
}
