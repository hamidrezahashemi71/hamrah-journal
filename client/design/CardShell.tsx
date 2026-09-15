import type { CSSProperties, ReactNode } from 'react'

import type { CardKindDefinition } from '../../shared/card-kinds/types.ts'
import styles from './CardShell.module.css'

/**
 * The row every card is drawn in. Three columns: the time, the entry, and the balance rail.
 *
 * **It never branches on the kind.** It is handed a `CardKindDefinition` and renders what the
 * definition declares — its hashtag and its accent token. That is why a fifth card kind needs
 * no change here, and why `switch (kind)` is a lint error outside the registry
 * (ARCHITECTURE.md §3).
 *
 * The `balance` slot is the signature of the design: it is passed only for cards that actually
 * moved the balance, so the rail reprints the number exactly where it changed and stays empty
 * everywhere else — the way a bank statement's balance column reads. It makes the
 * derived-never-stored model (D-003) visible on the page.
 */
interface CardShellProps {
  kind: CardKindDefinition
  /** The clock time as the user wrote it, e.g. '23:30'. */
  time: string
  /** The full instant behind it, so `<time>` is machine-readable and not just a string. */
  dateTime?: string
  /**
   * The instant's date, shown under the time — passed only when it differs from the day this row
   * is filed under.
   *
   * Almost always absent, which is the point: a row whose date disagrees with its tab is either
   * the New York close (correct, and worth being able to see) or a mistake (which was invisible
   * and therefore permanent until it could be seen). Ordering is by instant, so a date nothing
   * displays is a row sorted by a value the reader cannot check.
   */
  dateNote?: ReactNode
  meta?: ReactNode
  amount?: ReactNode
  balance?: ReactNode
  actions?: ReactNode
  /**
   * The card's screenshots, under its text.
   *
   * Threaded like `actions` and `dateNote`: built by the list, placed by the kind (D-040). The
   * shell does not know whether this kind has images — `hasImages` on the definition is what
   * decides, and the list reads it (D-051).
   */
  media?: ReactNode
  children: ReactNode
}

export function CardShell({ kind, time, dateTime, dateNote, meta, amount, balance, actions, media, children }: CardShellProps) {
  return (
    <article
      // A row with no balance gives the rail's width back to its text (11d, the owner's ruling). Beside
      // TradingView the window is narrow, and an empty ruled column cost most of a note's line length.
      // Decided by the slot, never the kind: whichever card is handed a balance keeps the rail.
      className={`${styles.row} ${balance === undefined ? styles.noRail : ''}`}
      // The registry names a token; this resolves it. A guard test proves every kind's accent
      // is really defined in tokens.css, so a new kind cannot ship with an undefined colour.
      style={{ '--kind-accent': `var(--${kind.accent})` } as CSSProperties}
    >
      <div className={styles.when}>
        <time className={`${styles.time} tabular`} dateTime={dateTime}>
          {time}
        </time>
        {dateNote !== undefined && (
          <span className={`${styles.dateNote} tabular`} dir="ltr">
            {dateNote}
          </span>
        )}
      </div>

      <div className={styles.entry}>
        <div className={styles.header}>
          {/*
            A hashtag is the kind's canonical Latin name, never translated — and in a right-to-left page its
            `#` is a neutral character the paragraph moves to the end: `#plan` read `plan#`. `<bdi dir="ltr">`
            isolates it and adds no character to the text (D-155).
          */}
          <span className={styles.hashtag}>
            <bdi dir="ltr">{kind.hashtag}</bdi>
          </span>
          {meta !== undefined && <span className={styles.meta}>{meta}</span>}
          {amount !== undefined && <span className={styles.amount}>{amount}</span>}
          {actions !== undefined && <span className={styles.actions}>{actions}</span>}
        </div>
        {children}
        {media}
      </div>

      {balance !== undefined && <div className={`${styles.rail} tabular`}>{balance}</div>}
    </article>
  )
}
