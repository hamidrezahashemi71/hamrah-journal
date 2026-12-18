/**
 * «مکث» — a pause of the trading day (PAUSE-1, D-1122) — `FARSI_COPY_REVIEW.md` §156, APPROVED 2026-12-02. Every time here arrives
 * with its clock's word already on it (`at`: «14:30 بروکر» on a broker clock), so no sentence names a bare time (§156's note).
 */
const en = {
  pause: {
    name: 'Pause',
    hint: 'Until you resume or the time you choose: no new plan, no send. Orders already in MetaTrader and open positions are not touched.',
  },
  resume: { name: 'Resume', hint: 'Ends the pause now' },
  menu: {
    heading: 'Pause trading',
    note: 'Orders already in MetaTrader and open positions are not touched.',
    open: 'Until I resume',
    openLine: 'at the latest, the trading day’s end',
    timed: (minutes: string, at: string): string => `${minutes} minutes — until ${at}`,
    until: 'Until…',
    /** The fold's time box — on a broker clock, and on his own for an account bound to no login. */
    field: { broker: 'Broker time', local: 'Time' },
    yourTime: (local: string): string => `${local} your time`,
    press: 'Pause',
    shut: (end: string): string => `Past the trading day’s end (${end})`,
    fieldError: (end: string): string => `A time after now and before ${end}`,
  },
  /** The server's refusals, in his words (C3) — inline in the menu, never a toast. */
  refused: {
    PAUSED: 'The day is already paused',
    DAY_ENDED: 'The day is ended — no pause needed',
    NOT_PAUSED: 'The day is not paused',
    NO_CLOCK: 'MetaTrader’s clock has not been read today — no pause yet',
  },
  failed: { pause: 'The pause was not saved', resume: 'The pause was not ended' },
  state: {
    timed: (at: string): string => `Paused until ${at}`,
    open: 'Paused',
    tip: (from: string, at: string, local: string): string => `Since ${from} · until ${at} (${local} your time)`,
  },
  early: {
    title: (at: string): string => `Resume before ${at}?`,
    line: (at: string, left: string): string => `You paused until ${at} — ${left} minutes left.`,
    stay: 'Stay paused',
    now: 'Resume now',
  },
  /** Every door of a new plan, shut while paused (§156 rows 20–21): its tooltip, the form's line, «تکثیر»'s note. */
  birth: {
    timed: (at: string): string => `The day is paused until ${at} — no new plan until then.`,
    open: 'The day is paused — no new plan until you resume.',
    kept: 'Your text is kept.',
    /** The fast plan's way in, once his day is over (FAST-PLAN-1) — §179, PROPOSED; made of two approved sentences. */
    ended: 'The day is over — no plan is sent until the trading day ends.',
  },
  /** One quiet line on a #trade opened by hand inside a pause (ruled; §156 row 28). */
  openedInPause: 'opened during a pause',
  /** A broker clock's time, said as such («14:30 بروکر»); his own clock's is the bare time. */
  brokerAt: (time: string): string => `${time} broker`,
}

export default en
