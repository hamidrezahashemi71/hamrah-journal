import type { AlertEvent } from '../../../shared/schemas/alert-event.ts'
import { isPlayedClock } from '../../app/clockKind.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { useDayRules } from '../day-rules/dayRules.ts'
import { DayEndButton } from '../day-end/DayEndButton.tsx'
import { DayResultsLine, dayResultsPlace } from '../day-results/index.ts'
import { PauseControls } from '../day-pause/index.ts'
import { UntaggedToday } from '../plays/UntaggedToday.tsx'
import { UnansweredResults } from '../after-result/AfterResultLine.tsx'
import { AlertList } from './AlertList.tsx'
import { AlertRow } from './AlertRow.tsx'
import { GuardLine } from './GuardLine.tsx'
import { alertNotes, alertText, pushNote, telegramNote } from './alertText.ts'
import { sameAs, textOfNode } from './collapse.ts'
import { LIVE_GUARD_WORDS } from './locale/index.ts'
import { MuteTodayToggle } from './MuteTodayToggle.tsx'
import { isMuted } from './muted.ts'
import { NewsToggle } from './NewsToggle.tsx'
import { useDayGuard } from './dayGuard.tsx'
import { StripRows } from './StripRows.tsx'
import { NoInstrumentLine, useNoInstrument } from '../terminal/checklist/NoInstrument.tsx'
import styles from './AlertStrip.module.css'

/**
 * **What the live guard fired on this day, and — today — what it is doing** (5L-A, spec §2: "a banner on the day
 * view for everything"). Under the day's caption, beside the daily-limit note it grew out of.
 *
 * - **A row per alert**: when, which rule, and the figures it was measured from. Dense, like the journal it sits in.
 * - **No colour.** Profit and loss are the only saturated colours here (D-031), and a broken rule deliberately gets
 *   none (D-140): the level is carried by the row's weight and its rule, and the words carry the meaning.
 * - **Today, one faint line of the guard** (GUARD-BOX-1, D-1141): the risk left, the trades, the guard in two words —
 *   its whole now (what it is doing, the budget, the limits, the phone) in the side box beside the day, or behind the
 *   line's press where the column is not drawn (`GuardLine`, `GuardNow`). A silent guard is still told apart from one that
 *   is not running. A past day shows its alerts and no status: nothing about now belongs to it. Its row is the day's
 *   results' instead — one faint line while the side column is not drawn (DAY-STATS-1 C3, D-1159: `DayResultsLine`).
 * - **An alert that did not reach his phone says so** (5L-A-2); that an account cannot reach it at all is the guard's now's.
 * - **No sizing panel** (UX-10A item 4, D-1015): «حجم ورود بعدی» left the day status by his brief — sizing lives in the
 *   plan form; his «تاچ اول» warning moved there with it.
 * - **Consecutive repeats of one alert are one row** (`collapse.ts`, PLAN-1): `22:21–22:25 · R13a ×5` and the sentence
 *   once, opening to the five rows. Display only — every row is still in the page, and nothing is written. Its tooltip
 *   counts the rows the Telegram gate held back (FIELD-1C): «4 پیام به تلگرام فرستاده نشد».
 * - **The list is an accordion, folded by default** (FIELD-2, `AlertList`): one line of counts by level, and today's
 *   level-3 alerts under it. The rows above it — the faint line and «پایان روز» — are never folded.
 * - **One height on every day** (FIELD-3 item 2, D-638): those lines are reserved rows (`StripRows`), blank where they do
 *   not apply, and the alerts' area is fixed for each state of the fold — so the first card starts at the same point on
 *   a day of no alerts, of thirty, and while the read is on its way.
 * - **«ساکت کردن امروز» on a line that reached Telegram** (FIELD-1C, `MuteTodayToggle`), beside «نادیده».
 *
 * It warns. It never blocks a save and never touches MetaTrader (spec §1.1, §1.3).
 */
export function AlertStrip({ accountId, day, today, currency }: {
  accountId: string
  day: string
  today: string
  currency: string
}) {
  const words = useWords(LIVE_GUARD_WORDS)
  const live = day === today
  // GREEN-3's «پایان روز» and PLAY-1A's untagged row read today's rules.
  const rules = useDayRules(accountId)
  // The day panel's one read of the guard (`dayGuard.tsx`), shared with the open #trade cards (FIELD-1B).
  const guard = useDayGuard()
  const data = guard?.alerts.data ?? null
  const reload = guard?.alerts.reload ?? (() => undefined)
  // TERM-1 item 4: with no instrument the clock cannot be sampled — said once, as its cause, by the line above the rows.
  const noInstrument = useNoInstrument()
  // DAY-STATS-1 C3 (D-1159): a day that is not live gives the guard's row to its results' narrow line — on a past day only
  // (`dayResultsPlace`, the column's own rule; a day not live can never be `ended`, so no open-position read is asked).
  const past = !live && dayResultsPlace({ day, localToday: today, rules, openPositions: null, playedClock: isPlayedClock() }) === 'past'
  const pushes = new Map((data?.pushes ?? []).map((push) => [push.alert_id, push]))
  const sends = new Map((data?.telegram ?? []).map((send) => [send.alert_id, send]))
  const skipped = new Set((data?.telegram_skips ?? []).map((skip) => skip.alert_id))
  const ignored = new Set(data?.ignored_news ?? [])
  const silenced = (alert: AlertEvent): boolean => isMuted(data?.muted_today ?? [], alert) // UX-8 B1: one silence, everywhere
  const mute = (alert: AlertEvent) => (
    <MuteTodayToggle alert={alert} muted={data?.muted_today ?? []} reachedTelegram={sends.has(alert.id) || skipped.has(alert.id)} words={words} onChanged={reload} />
  )
  const row = (alert: AlertEvent) => (
    <AlertRow key={alert.id} alert={alert} push={pushes.get(alert.id)} send={sends.get(alert.id)} words={words} currency={currency} silenced={silenced(alert)}
      action={<><NewsToggle alert={alert} accountId={accountId} ignored={ignored} words={words} onChanged={reload} />{mute(alert)}</>} />
  )

  return (
    <section className={styles.strip} aria-label={words.title} data-alert-strip>
      <NoInstrumentLine place="strip" />
      <StripRows
        guard={live
          ? <GuardLine accountId={accountId} today={today} currency={currency} noInstrument={noInstrument} />
          : <div className={styles.row} data-strip-row="guard">{past && <DayResultsLine accountId={accountId} day={day} />}</div>}
        dayEnd={live && rules !== null && rules.day !== null && <PauseControls accountId={accountId}><DayEndButton accountId={accountId} ended={rules.day_end} liveOrders={rules.live_orders} paused={rules.pause !== null} /></PauseControls>} untagged={live && rules !== null && rules.day_end !== null && <><UntaggedToday accountId={accountId} /><UnansweredResults /></>}
      />
      <AlertList alerts={data?.alerts ?? []} known={data !== null} live={live} keyOf={(alert) => ({
        // The same thing said again: the rule, its level, and the words on screen. One that did not reach his phone stands alone.
        same: sameAs(alert.rule, alert.level, textOfNode(alertText(alert, words, currency)), textOfNode(alertNotes(alert, words, currency))),
        standsAlone: pushNote(pushes.get(alert.id), words) !== null || telegramNote(sends.get(alert.id), words) !== null,
      })} row={row} mute={mute} skipped={skipped} silenced={silenced} words={words} currency={currency} />
    </section>
  )
}
