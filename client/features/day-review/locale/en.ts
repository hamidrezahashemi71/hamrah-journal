import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'

/**
 * The day's `#review` (DAY-REVIEW-1, D-541) — `FARSI_COPY_REVIEW.md` §59. The answers are his own words, in whichever
 * language he types them; `#review`, rule ids, setup names and every figure stay Latin.
 */
const en = {
  offer: 'Review the day',
  /** Why the review is not offered. Nothing is written while one of these stands. */
  refused: {
    'day-not-ended': 'The review opens when the broker’s day has ended.',
    'clock-unknown': 'No review yet: the broker’s clock has not been measured for this account. Sync a day with MetaTrader first.',
    'not-reconciled': (difference: ReactNode): ReactNode => sentence('No review yet: the journal and MetaTrader differ by ', difference, '. Reconcile first.'),
    'cannot-reconcile': 'No review yet: MetaTrader cannot be read now, so the day cannot be reconciled.',
  },
  form: {
    legend: 'Review of the day',
    best: 'Best thing today',
    mistake: 'Biggest mistake',
    tomorrow: 'One thing for tomorrow',
    discipline: 'Discipline, 1 to 5',
    noRating: 'No rating',
    left: (count: number): ReactNode => sentence(ltr(String(count)), ' left'),
    save: 'Save review',
    saveAnswers: 'Save answers',
    edit: 'Edit answers',
    /** What the review before this one set, read beside this one: did he do it? */
    previous: (day: string, text: ReactNode): ReactNode => sentence('Set on ', ltr(day), ' for the next day: ', text),
    /** AI-1C: beside an answer still exactly as Claude's evening draft wrote it. */
    fromDraft: 'Claude’s draft',
  },
  /** AI-1C: Claude's proposals under the answers — each applied only by its own press. */
  draft: {
    title: (time: string): ReactNode => sentence('Claude’s draft, ', ltr(time), ' — edit before you save'),
    exit: (reason: string): string => `Exit reason: ${reason}`,
    tags: (tags: string): string => `Mistakes: ${tags}`,
    apply: 'Apply',
    applied: 'On the card',
    applyFailed: 'Not applied to the card.',
    plans: 'Plans not acted on',
    planLine: (time: string, label: string): ReactNode => sentence(ltr(`${time} ${label}`)),
  },
  saved: {
    rating: (rating: number): ReactNode => sentence('Discipline ', ltr(`${String(rating)}/5`)),
    changed: 'Changed after review',
    again: 'Take the snapshot again',
    againFailed: 'The snapshot was not taken again.',
    snapshots: (count: number): ReactNode => sentence(ltr(String(count)), ' snapshots kept'),
    facts: 'The day’s facts',
  },
  carryOver: {
    line: (day: string, text: ReactNode): ReactNode => sentence('One thing for today, from the review of ', ltr(day), ': ', text),
    dismiss: 'Got it',
    notClosed: 'This was not closed. Try again.',
  },
  facts: {
    notMeasured: 'not measured',
    of: (count: number, total: number): ReactNode => ltr(`${String(count)}/${String(total)}`),
    trades: 'Trades',
    tradesLine: (count: number, closed: number): ReactNode => sentence(ltr(String(count)), ' · closed ', ltr(String(closed))),
    net: 'Net',
    sumR: (r: string, count: number): ReactNode => sentence('Sum ', ltr(`${r} R`), ' (n=', ltr(String(count)), ')'),
    noR: 'No R: no trade has a stop when set',
    process: 'Process',
    setupNamed: 'Setup named',
    checklist: 'Checklist',
    complete: 'complete',
    incomplete: 'not complete',
    unanswered: 'not answered',
    followedPlan: 'Followed the plan',
    mistakes: 'Mistakes',
    noMistakes: 'none tagged',
    withoutReason: 'Without a reason',
    risk: 'Risk',
    profitLock: 'Profit lock',
    lockReached: (trigger: ReactNode, peak: ReactNode, last: ReactNode): ReactNode => sentence('reached at ', trigger, ' · peak ', peak, ' · last ', last),
    alerts: 'Alerts',
    noAlerts: 'none logged',
    budget: 'Daily budget',
    budgetUsed: 'Most of it used',
    openRisk: 'Most open risk',
    /** PROP-1, §77: the prop limits in force that day, and the most an alert saw of each. */
    prop: 'Prop rules',
    propOpenRisk: (limit: string, peak: ReactNode): ReactNode => sentence('open risk ', ltr(`${limit}%`), ' · most ', peak),
    propFloating: (limit: string, peak: ReactNode): ReactNode => sentence('floating loss ', ltr(`${limit}%`), ' · most ', peak),
    propBasis: { balance_sod: 'of the day’s start balance', equity_now: 'of equity' },
    /** PROP-2, §80: the firm's own ceilings in force that day, the most an alert saw of each, and the breach. */
    ceiling: 'Prop ceilings',
    ceilingDaily: (limit: string, peak: ReactNode): ReactNode => sentence('daily drawdown ', ltr(`${limit}%`), ' · most ', peak),
    ceilingTotal: (limit: string, peak: ReactNode): ReactNode => sentence('total drawdown ', ltr(`${limit}%`), ' · most ', peak),
    ceilingBreach: { R30: 'daily drawdown BREACHED', R31: 'total drawdown BREACHED' },
    plans: 'Plans',
    plansLine: (written: number, filled: number, notTaken: number, closed: number, open: number): ReactNode =>
      sentence('written ', ltr(String(written)), ' · filled ', ltr(String(filled)), ' · not taken ', ltr(String(notTaken)), ' · not filled ', ltr(String(closed)), ' · open ', ltr(String(open))),
    accuracy: 'Analysis accuracy',
    source: { own: 'My own analysis', ai: 'AI', none: 'No analysis' },
    accuracyLine: (plans: number, filled: number, target: number, stop: number, undecided: number): ReactNode =>
      sentence('plans ', ltr(String(plans)), ' · filled ', ltr(String(filled)), ' · target ', ltr(String(target)), ' · stop ', ltr(String(stop)), ' · undecided ', ltr(String(undecided))),
    time: 'Entries',
    /** CTX-1, §63: the day's context as the review froze it — «ساختار روز» since SMB7 ruling 5a (§114). */
    context: 'Day structure',
    contextUnset: 'Not set',
    /** WRAP-2, §64: the day's news as the review froze it — «روز خبر: CPI 16:00». */
    news: 'News day',
    /** FIELD-1F, §73: the day's moods as the review froze them, in order. */
    mood: 'Mood',
    moodUnset: 'Not recorded',
    moodArrow: ' → ',
    /** GREEN-1, §78: the day's entries counted — plan age, the fast and the planless, after a loss, the first mood. */
    entry: 'Plan to entry (median)',
    entryMedian: (minutes: number, n: number): ReactNode => sentence(ltr(`${String(minutes)} min`), ' ', ltr(`(n=${String(n)})`)),
    entryNoPlan: 'no plan',
    entryFast: 'under 10 min or no plan ',
    entryAfterLoss: 'within 15 min of a loss ',
    entryMood: 'mood at first entry: ',
    /** EXEC-1 / PLAN-SWEEP (v10) — `FARSI_COPY_REVIEW.md` §82, APPROVED with the EXEC-1 plan (2026-10-23). */
    entries: 'Entries',
    entriesLine: (plan: number, total: number, manual: number): ReactNode => sentence('from a plan: ', ltr(`${String(plan)} of ${String(total)}`), ' · manual: ', ltr(String(manual))),
    sweep: 'Yesterday’s plans',
    sweepLine: (withdrawn: number, missed: number): ReactNode => sentence(ltr(String(withdrawn)), ' withdrawn · ', ltr(String(missed)), ' missed'),
    newsNone: 'No',
    newsUnknown: 'Unknown — the calendar did not cover this day',
    timeLine: (inside: number, outside: number): ReactNode => sentence('inside allowed hours ', ltr(String(inside)), ' · outside ', ltr(String(outside))),
    noHours: 'no allowed hours set',
  },
  failed: 'The review was not saved. Your answers are still here.',
  /** The AI package of a day or a range (D-542): written to the export folder, for him to open with an AI. */
  export: {
    button: 'Export for AI',
    range: 'A range…',
    from: 'From',
    to: 'To',
    run: 'Export the range',
    done: (written: number, skipped: number, folder: ReactNode): ReactNode =>
      sentence('Exported: ', ltr(String(written)), written === 1 ? ' day written' : ' days written', folder === null ? '' : sentence(' (', folder, ')'), ', ', ltr(String(skipped)), ' with no cards.'),
    failed: (error: string): ReactNode => sentence('The export was not written. ', error),
    /** WRAP-1 item 2 (D-544): the folder just written, in Windows Explorer. */
    open: 'Open folder',
    openFailed: (error: string): ReactNode => sentence('The folder was not opened: ', error),
  },
}

export default en
