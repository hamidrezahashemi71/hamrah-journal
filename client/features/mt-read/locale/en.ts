import type { ReactNode } from 'react'

import { ltr, sentence } from '../../../app/locale/isolate.ts'

/**
 * **«آخرین خواندن از متاتریدر»'s words** (GUARD-BOX-1 C5, the week note's item 8; D-1143) — FARSI_COPY_REVIEW §161,
 * APPROVED 2026-12-04 18:35 (the plan's §6 rows 26–39, row 31 cut; rows 40–41 added in the build). English is the source
 * (O4). Every figure arrives as text and is isolated here (`ltr`), so a time, an age or a #NN keeps its place in a Farsi
 * line (D-1139). «خواندن دوباره» (`again`): §163 rows 1–5, APPROVED 2026-12-04 23:18 (GUARD-READ-1, D-1148).
 */
const words = {
  /** Row 26 — the box's title, and the line's name before its time. */
  title: 'Last read from MetaTrader',
  /** Rows 27–28 — the read's age beside its time: whole seconds under a minute, whole minutes after. */
  ago: (seconds: string): ReactNode => sentence(ltr(seconds), ' s ago'),
  agoMin: (minutes: string): ReactNode => sentence(ltr(minutes), ' min ago'),
  /** Row 41 — the warning mark's name beside a read older than 20 s: never colour alone. */
  stale: 'not current',
  /** Row 29 — the connector, the terminal or its route not answering, or an answer that cannot be read. */
  silent: 'MetaTrader is not answering',
  /** Row 30 — the last answer this visit saw, faint under row 29. */
  lastAnswer: (time: string): ReactNode => sentence('last answer ', ltr(time)),
  /** Row 32 — the newest of today's position events: «Last change 14:22 · #03 filled». */
  lastChange: (time: string, number: string, what: string): ReactNode => sentence('Last change ', ltr(time), ' · ', ltr(number), ' ', what),
  /** Rows 33–37 and 40 — what happened, the feed's own events. */
  what: { fill: 'filled', partial: 'part closed', closed: 'closed', exit: 'exit', sl: 'stop moved', tp: 'target moved' },
  /** Row 38. */
  noChange: 'No change today',
  /** Row 39 — the last change's tooltip: what it covers. */
  lastChangeHint: 'Today’s fills, closes and stop or target moves',
  /** §163 rows 1–5 — the press, its tooltip, and what it says beside it until his read comes. */
  again: {
    press: 'Read again',
    hint: 'Reads everything from MetaTrader again now — positions, orders and today’s deals',
    reading: 'Reading…',
    /** Row 4 — the read's own moment, his clock. */
    read: (time: string): ReactNode => sentence('Read ', ltr(time)),
    notRead: 'Not read yet',
  },
}

export default words
