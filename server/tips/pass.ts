import { ROTATION } from '../../shared/lessons/triggers.ts'
import { TIP_ANSWER_WORDS } from '../../shared/tips/words.ts'
import type { Theme } from '../../shared/theme.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import { rotationHeld } from '../domain/tips/hold.ts'
import { rotationDueAtMs } from '../domain/tips/rotation.ts'
import { headerCallDay } from '../http/account-broker-day.ts'
import type { LoopPass } from '../live/mount.ts'
import { getAccount } from '../repository/accounts.ts'
import { listCardsByDay } from '../repository/cards.ts'
import { answerImpression, listImpressionsOfDay } from '../repository/lesson-impressions.ts'
import { showTips, tipPosition, type TipDeps } from './look.ts'
import type { TipPalette } from './palette.ts'
import type { TipWindow } from './window.ts'

/**
 * **The mentor's rotation, on the guard's one loop** (MENTOR-1B, SMB7 item 2; the owner's rulings R1, R4, R6, R7) — for
 * the account MetaTrader is logged into, from his first open of the journal that broker day: when the seeded schedule
 * says (`rotation.ts`) and nothing holds it (`hold.ts`), one tip is chosen (`selectTip`, `ROTATION`), written, and
 * shown in its window; his press comes back as the impression's answer. Its `changedAt` joins the status's
 * `breakouts_at`, so the page re-reads with no new field — a liked tip then appears beside the day's cards.
 *
 * Silent, writing nothing, when the rotation is off («desktop» unset), the account has no broker day, the window cannot
 * wear the app's colours, or the day's cap leaves it nothing — a tip is written only when it is shown.
 */
export interface TipPassDeps extends TipDeps {
  readonly window: TipWindow
  readonly language: () => 'fa' | 'en'
  /** The window's colours for the theme the page last reported; null when the token sheet cannot give them. */
  readonly palette: (theme: Theme) => TipPalette | null
  readonly afterWrite: () => void
  readonly report?: (message: string) => void
}

export function createTipPass(deps: TipPassDeps): LoopPass {
  let changedAt: string | null = null
  let saidNoPalette = false
  const changed = (): void => { changedAt = nowIsoWithOffset(deps.now()); deps.afterWrite() }
  return {
    changedAt: () => changedAt,
    tick(now, watched) {
      const settings = deps.settings()
      const account = watched === null ? null : getAccount(deps.db, watched.accountId)
      if (account === null || !settings.desktop || settings.max_per_day === 0) return
      const day = headerCallDay(deps.db, account, now)
      if (day === null) return
      const status = deps.status()
      const nowMs = now.getTime()
      const count = status.state === 'watching' && status.account_id === account.id ? (status.open_positions ?? null) : null
      const positionsChangedAtMs = deps.memory.positions(account.id, count, nowMs)
      const rotations = listImpressionsOfDay(deps.db, account.id, day).filter((row) => row.trigger_code === ROTATION)
      const last = rotations.at(-1)
      const due = rotationDueAtMs({
        accountId: account.id, brokerDay: day, firstLookAtMs: deps.memory.firstLookAtMs(account.id, day), shownToday: rotations.length,
        lastShownAtMs: last === undefined ? null : Date.parse(last.shown_at),
      })
      if (due === null || nowMs < due || rotationHeld({ busyUntilMs: deps.memory.busyUntilMs(), positionsChangedAtMs }, nowMs)) return
      const palette = deps.palette(deps.memory.theme())
      if (palette === null) {
        if (!saidNoPalette) deps.report?.('[tips] the window cannot read the app’s colours from tokens.css — the rotation is silent')
        saidNoPalette = true
        return
      }
      const [shown] = showTips(deps, account, day, [ROTATION], tipPosition(status, account.id, listCardsByDay(deps.db, account.id, day)))
      if (shown === undefined) return
      changed()
      const language = deps.language()
      deps.window(
        { text: shown.lesson.text_fa, mentor: shown.lesson.mentor, seconds: settings.window_seconds, rtl: language === 'fa', words: TIP_ANSWER_WORDS[language], palette },
        (response) => { if (answerImpression(deps.db, shown.impression.id, response, nowIsoWithOffset(deps.now())) === 'ANSWERED') changed() },
      )
    },
  }
}
