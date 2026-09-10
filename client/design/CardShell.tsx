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
  meta?: ReactNode
  amount?: ReactNode
  balance?: ReactNode
  actions?: ReactNode
  children: ReactNode
}

export function CardShell({ kind, time, dateTime, meta, amount, balance, actions, children }: CardShellProps) {
  return (
    <article
      className={styles.row}
      // The registry names a token; this resolves it. A guard test proves every kind's accent
      // is really defined in tokens.css, so a new kind cannot ship with an undefined colour.
      style={{ '--kind-accent': `var(--${kind.accent})` } as CSSProperties}
    >
      <time className={`${styles.time} tabular`} dateTime={dateTime}>
        {time}
      </time>

      <div className={styles.entry}>
        <div className={styles.header}>
          <span className={styles.hashtag}>{kind.hashtag}</span>
          {meta !== undefined && <span className={styles.meta}>{meta}</span>}
          {amount !== undefined && <span className={styles.amount}>{amount}</span>}
          {actions !== undefined && <span className={styles.actions}>{actions}</span>}
        </div>
        {children}
      </div>

      <div className={`${styles.rail} tabular`}>{balance}</div>
    </article>
  )
}
