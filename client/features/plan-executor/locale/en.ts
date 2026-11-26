import { CANCEL_NOTICE_WORDS } from '../../../../shared/executor/cancel-notice.ts'
import { REFUSAL_WORDS } from '../../../../shared/executor/refusal-words.ts'

/**
 * The plan executor on the journal's side (EXEC-1) — `FARSI_COPY_REVIEW.md` §82, APPROVED with the EXEC-1 plan (2026-10-23); its Q1 («برداشته شد») is open. The button and dialog on a
 * #plan, every gate S1–S9, every status of a sent order and every refusal code the EA can answer, the Settings section.
 * Figures arrive formatted: money as the app writes it, R:R and percentages in Latin digits.
 */
const words = {
  send: 'Send to MetaTrader',
  // §136 (UX-11A2 item 7, D-1035): the plan's one primary — its face beside the rocket; `send` stays its name and tooltip.
  sendFace: 'MetaTrader',
  cancelling: 'Cancelling',
  dialogTitle: 'Send a pending order to MetaTrader',
  confirm: 'Send',
  cancel: 'Cancel',
  checking: 'Checking the gates…',
  blocked: 'Nothing is sent while a row is ✖ — the plan stays saved.',
  dry: 'The executor is in DRY_RUN: it will check the order and place nothing.',
  rows: {
    entry: 'Entry',
    sl: 'Stop',
    tp: 'Target',
    lots: 'Lots',
    risk: 'Risk',
    rr: 'R:R',
  },
  riskValue: (money: string, pct: string | null) => (pct === null ? money : `${money} (${pct}%)`),
  unknown: '—',
  fields: { symbol: 'symbol', side: 'side', entry: 'entry', stop: 'stop', target: 'target', lots: 'lots' },
  gates: {
    complete: '✓ The plan is complete',
    incomplete: (missing: string) => `✖ The plan is not complete: ${missing}`,
    stopSide: '✖ The stop is on the wrong side of the entry',
    targetSide: '✖ The target is on the wrong side of the entry',
    notToday: (day: string) => `✖ This plan is from ${day}, not today`,
    notOpen: '✖ This plan is not open',
    awaitingTrigger: '✖ Waiting for the trigger — press «Triggered» first',
    rrOk: (rr: string, min: string, source: string) => `✓ R:R ${rr} — the ${source}’s minimum is ${min}`,
    rrBelow: (rr: string, min: string, source: string) => `✖ R:R ${rr} is below the ${source}’s minimum ${min}`,
    rrUnset: (rr: string | null) => (rr === null ? '✓ No minimum R:R is set' : `✓ R:R ${rr} — no minimum is set`),
    source: { setup: 'play', account: 'account' },
    riskOk: (risk: string, cap: string) => `✓ Risk ${risk} within the per-trade cap ${cap}`,
    riskAbove: (risk: string, cap: string) => `✖ Risk ${risk} is above the per-trade cap ${cap}`,
    riskUnset: (risk: string) => `✓ Risk ${risk} — no per-trade cap is set`,
    unpriced: '✖ This symbol has no price definition here',
    exitCostUnknown: '✖ The exit cost is not known — no commission to size from yet',
    budgetOk: (room: string, risk: string) => `✓ The day’s budget has ${room} for ${risk}`,
    budgetLow: (room: string, risk: string) => `✖ The day’s budget has ${room}, less than the plan’s ${risk}`,
    budgetUnset: '✓ No daily budget is set',
    budgetUnknown: '✖ The day’s budget is not known',
    dailyLimit: '✖ The daily loss limit is reached',
    propOk: '✓ The prop firm’s limits have room',
    propUnset: '✓ No prop firm limit is set',
    propLow: (which: string, room: string, risk: string) => `✖ ${which}: ${room} of room, less than the plan’s ${risk}`,
    propUnknown: (which: string) => `✖ ${which}: room not known`,
    prop: { 'open-risk': 'Prop open risk', daily: 'Prop daily drawdown', total: 'Prop total drawdown' },
    dayOk: '✓ The day’s rules allow it',
    dayEnded: '✖ The day is ended',
    moodGate: (mood: string) => `✖ The mood gate is closed (Q1: ${mood})`,
    maxTrades: (n: number, max: number) => `✖ Trade ${String(n)} of ${String(max)} — today’s limit is reached`,
    revenge: (until: string) => `✖ The window after a loss runs until ${until} broker time`,
    hours: '✖ Outside your allowed hours',
    nearRollover: '✖ Less than 15 minutes to the end of the trading day',
    noLive: '✓ No live order for this plan',
    // UX-9 item 1 (D-1013): sent again after an unfilled end; never beside a live order, never after a fill.
    resend: (how: string) => `✓ This plan’s last order ${how} — it can be sent again`,
    // NOT_PLACED: FARSI_COPY_REVIEW §152 (EXEC-SENT-1, D-1102), PROPOSED — a doubt settled not placed.
    ended: { REMOVED: 'was removed', EXPIRED: 'expired', REFUSED: 'was refused', WOULD_PLACE: 'was a dry run', UNSENT: 'was not sent', NOT_PLACED: 'was not placed' },
    planWaiting: '✖ The last order still awaits the executor’s answer — not sent again until it comes',
    planLive: (until: string) => `✖ This plan’s order is in MetaTrader (until ${until} broker time) — cancel it first`,
    planCancelling: '✖ Its cancel was sent — waiting for the order to be removed',
    planUnknown: '✖ Whether the last order was placed is not known — look in MetaTrader',
    planFilled: '✖ This plan’s order filled — a filled plan is not sent again',
    // §152, PROPOSED: after a «not placed», until a read after it shows no trace of the order (EXEC-SENT-1).
    settleRead: '✖ The journal reads MetaTrader once more before this plan is sent again — a few seconds',
    siblingLive: '✖ The other alternative of this scenario has a live order',
    healthy: (mode: string, version: string) => `✓ The executor is running (${mode}, ${version})`,
    guardStale: '✖ The guard is not reading this account',
    heartbeatStale: '✖ The executor is not running in MetaTrader',
    eaDisabled: '✖ The executor in MetaTrader is switched off',
    algoOff: '✖ Algo Trading is off in MetaTrader (Ctrl+E)',
    wrongLogin: (login: string) => `✖ MetaTrader has another account open (${login})`,
    switchOn: '✓ Plan execution from the journal is on',
    switchOff: '✖ Plan execution from the journal is off',
    noToken: '✖ No token is set',
    noLogin: '✖ This account has no MetaTrader login',
    noFacts: '✖ Not known — the guard has not read the day',
  },
  status: {
    SENT: 'Sent — waiting for the executor',
    UNSENT: 'Not sent — the request file could not be written',
    WOULD_PLACE: 'DRY_RUN: it would have been placed — nothing is in MetaTrader',
    PLACED: (until: string) => `Waiting to fill · until ${until} broker time`,
    REFUSED: (why: string) => `Refused: ${why}`,
    REMOVED: 'Removed',
    EXPIRED: 'Expired',
    FILLED: 'Filled',
  },
  cancelled: (why: string) => `Cancel sent: ${why}`,
  cancelledAt: (time: string, why: string) => `Cancel sent ${time}: ${why}`,
  sentAt: (time: string) => `Sent ${time}`,
  cancelRefused: (why: string) => `The cancel was refused: ${why}`,
  cancelOrder: 'Cancel order',
  /** §148 (EXEC-CANCEL-1, D-1089), APPROVED with the plan 2026-11-23 (Q-a): the line, a cancel past the bound with no answer. */
  cancelUnanswered: (time: string) => `Cancel sent ${time} — no answer`,
  // §151 (EXEC-CANCEL-2, D-1100) — PROPOSED: which of the journal's tries the row's cancel is; his press refused (409).
  cancelTry: (n: string, max: string) => ` · try ${n} of ${max}`,
  cancelNotNow: 'This order cannot be cancelled right now — a cancel is already on its way, or it is no longer live. The plan’s line was read again.',
  /**
   * §148: the page's two toasts of a cancel that ended without removing the order — the refusal's sentence is the desktop
   * window's too (`shared/executor/cancel-notice.ts`); no answer, his own cancel's, with why as far as the heartbeat says.
   */
  notice: {
    ...CANCEL_NOTICE_WORDS.en,
    noAnswer: (order: string, seconds: string, why: string) =>
      `The cancel of ${order} got no answer in ${seconds} seconds — ${why}. The order may still be in MetaTrader: press «Cancel order» again, or remove it there.`,
    whyOff: 'the executor is not running in MetaTrader',
    whySilent: 'MetaTrader did not reply',
  },
  /** §136 (UX-11A2 item 11, D-1036): the reason of a cancel a change of conditions made — the journal's, OWNER on the wire. */
  replacedReason: 'conditions changed',
  /** §136 (UX-11A2 item 11): a live order's conditions changed by one press that cancels it and sends the plan again. */
  edit: {
    open: 'Change the cancel conditions',
    line: 'The live order is cancelled and this plan sent again with these conditions; if the second send is refused, the plan is left with no order.',
    press: 'Cancel and send again',
    working: 'Cancelling the order and sending again — up to 30 seconds…',
    sent: 'Conditions changed — the new order is sent',
    secondRefused: 'The old order was cancelled; sending again was refused — this plan has no live order now.',
    filled: 'The order filled before its cancel — nothing was sent again.',
    cancelRefused: (why: string) => `MetaTrader refused the cancel: ${why} — the order stands as it was.`,
    noAnswer: 'The cancel is written, but MetaTrader did not answer within 30 seconds — nothing was sent again. Once the order reads «Removed», send it from «MetaTrader».',
    noRead: 'The old order was removed, but no read of the day’s deals came after it within 30 seconds — nothing was sent again; send it from «MetaTrader».',
    notSent: 'The old order was cancelled, but nothing was sent again — this plan has no live order now.',
    notLive: 'This order is no longer live — it ended, filled or was cancelled meanwhile. Nothing was written.',
  },
  reasons: {
    OWNER: 'by you', PLAN_CLOSED: 'the plan closed', GATE_R1: 'daily loss limit', GATE_R6: 'the day’s trade limit',
    GATE_R29: 'rule Q1', GATE_R9: 'the day’s budget', DAY_END: 'end of day',
  },
  /** The EA's refusals and the terminal's own retcodes — one table with the desktop window's (`shared/executor/refusal-words.ts`). */
  refusals: REFUSAL_WORDS.en.refusals,
  terminalRefusals: REFUSAL_WORDS.en.terminalRefusals,
  /** UX-10C (§130, APPROVED 2026-11-20): his cancel conditions in the send dialog — a time always, a Bid level optionally. */
  conditions: {
    title: 'Cancel conditions',
    /** PLAN-CANCEL-1A (P2), §138, APPROVED 2026-11-20: a box the plan's «لغو ساختاری» filled, while it still holds the plan's value. */
    fromPlan: 'From the plan',
    timeLabel: 'Cancel at',
    modes: { minutes: 'minutes from now', until: 'broker time' },
    modesLabel: 'How the time is given',
    stepUp: 'Five minutes more',
    stepDown: 'Five minutes less',
    minutesError: 'Whole minutes, as digits',
    untilError: 'A broker time as HH:MM',
    untilPlaceholder: 'HH:MM',
    priceLabel: 'Cancel if Bid reaches',
    priceNote: 'Optional. HamrahExecutor watches it — MetaTrader must stay open.',
    priceError: (decimals: number) => `A price above zero, with at most ${String(decimals)} decimals`,
    rule: { GE: (price: string) => `Bid ≥ ${price}`, LE: (price: string) => `Bid ≤ ${price}` },
    rows: {
      timeOk: (time: string, minutes: number) => `✓ Cancelled at ${time} broker time (${String(minutes)} min) unless filled first`,
      timeBeforeNow: (clock: string) => `✖ ${clock} has passed — a time is never moved to tomorrow`,
      timeTooSoon: (minutes: number) => `✖ At least ${String(minutes)} minutes from now`,
      // §136 (UX-11A2 item 6, D-1034): his time up to the trading day's end — the 60-minute ceiling is gone.
      timeAfterDay: (time: string) => `✖ Later than the trading day’s end, ${time} broker time`,
      timeNoClock: '✖ The broker’s clock is not known',
      priceOk: (rule: string) => `✓ Cancelled if ${rule} unless filled first — MetaTrader must stay open`,
      priceEaOld: (version: string | null) => `✖ The executor${version === null ? '' : ` ${version}`} cannot watch a price — version 1.02 is needed`,
      priceEaOff: '✖ The executor is not running — a price cannot be watched',
      priceNoBid: '✖ No fresh Bid from MetaTrader — the side cannot be set',
      priceAtBid: (price: string) => `✖ The Bid is at ${price} now`,
      priceSide: '✖ This level is on the entry’s side — either the order never fills or the condition never cancels',
      // §136 (UX-11A2 item 11, D-1036): a change's second half — the Bid crossed his level since the press.
      priceSideMoved: (price: string) => `✖ The Bid crossed ${price} since your press — the same level would cancel from the other side`,
    },
    /** §136 (UX-11A2 item 6, D-1034): what the order's life runs into — said, never a refusal. */
    warn: {
      news: (windows: string) => `⚠ Still waiting through a high-impact news window: ${windows}`,
      newsWindow: (from: string, to: string, names: string) => `${from}–${to} broker time (${names})`,
      hours: (time: string) => `⚠ Still waiting after your allowed hours end, at ${time}`,
    },
    kind: {
      SPECIFIED: 'Time cancel by the broker itself — with MetaTrader closed too',
      DAY: 'Time cancel by the executor while MetaTrader is open; closed, the broker removes it at the trading day’s end',
      GTC: 'Time cancel by the executor only — MetaTrader must stay open; the broker never removes it',
      unknown: 'How the time is kept is not known — HamrahExecutor 1.02 says it',
    },
  },
  /** UX-10C (§130): a live order's conditions, and each end with its cause and moment. */
  card: {
    priceCancel: (rule: string) => ` · cancel if ${rule}`,
    notWatchedOld: (version: string) => `✖ The cancel price is not being watched — executor ${version}`,
    notWatchedOff: '✖ The cancel price is not being watched — the executor is not running',
    removedPrice: (price: string, time: string) => `Removed: the Bid reached ${price} · ${time} broker time`,
    endedAt: (time: string) => ` · ${time} broker time`,
  },
  /** PLAN-2 (§88): «اصلاح» on a send dialog's ✖ row, and the plan form's live rows. */
  fix: 'Fix',
  planGates: {
    notJudged: 'The guard is not reading this account right now — the day’s rules are checked when you send.',
    warnOnly: '✖ only warns here: the plan saves; sending stays shut until the row is ✓.',
    lotsAtCap: (lots: string) => `${lots} lot keeps within the cap.`,
  },
  retcode: REFUSAL_WORDS.en.retcode,
  settings: {
    title: 'Plan execution',
    intro: 'A saved plan can be sent to MetaTrader as one pending order, on your press. The journal only writes a request file; HamrahExecutor in MetaTrader places it — DRY_RUN first.',
    switch: 'Plan execution from the journal',
    switchHint: 'Off by default. Turn it on only once the firm confirms an order-placing EA is allowed.',
    // UX-11 item 14 (§135 APPROVED 2026-11-20): the lapse rule's minutes, in place of the morning sweep's «Yesterday’s open plans».
    lapse: 'Close an unsent plan by itself (minutes)',
    lapseNote: 'After it was written, last edited or triggered. A prep plan waits to the trading day’s end; a plan with «Out by», to that minute; a plan whose order ended, 15 minutes.',
    lapseError: 'A whole number from 15 to 720',
    heartbeat: (mode: string, on: boolean, version: string, seconds: number) => `Executor: ${mode} · ${on ? 'on' : 'off'} · version ${version} · ${String(seconds)} s ago`,
    heartbeatNone: 'The executor is not running in MetaTrader',
    token: 'Token shared with the executor',
    /** UX-6B: the token's own block in Settings → «اتصال‌ها», with the EA's heartbeat — §95, APPROVED 2026-10-29. */
    tokenTitle: 'Plan executor (MetaTrader)',
    tokenHint: '16 to 64 letters, digits, - or _. The same value goes in the EA’s Token input. Kept outside the journal, in no backup.',
    tokenSet: (last4: string) => `A token is set (…${last4}). Type a new one to replace it.`,
    tokenSave: 'Save the token',
    tokenSaved: 'The token is saved.',
    tokenError: 'The token was not saved: 16 to 64 letters, digits, - or _.',
    saveError: 'Could not save.',
    loadError: 'Could not read this account’s execution settings.',
  },
}

export default words
