import styles from './Skeleton.module.css'

/**
 * **The rows that are coming, while MetaTrader is read** (UX-1 item 5, D-370) — in place of a plain "Reading the
 * terminal…" line, a quiet outline of what will appear, so the panel does not jump from one line to many.
 *
 * **Explicit variants, not knobs** (`composition-patterns`, rule 12): each is shaped like one place's rows.
 * - `sync-rows` — the sync preview: a tick, a hashtag, two clocks, a line of text.
 * - `fill-rows` — the fill panel: a hashtag, a line, a button.
 * - `terminal-facts` — the terminal page: label and value pairs.
 *
 * **The words stay**, visually hidden in a `role="status"` region with `aria-busy`: a screen reader still hears
 * "Reading the terminal…", and so does every spec that waits for it to go. The shimmer is motion that means "working",
 * so `prefers-reduced-motion` turns it into a still outline (the CSS).
 */
export type SkeletonVariant = 'sync-rows' | 'fill-rows' | 'terminal-facts'

const ROWS = 3

export function Skeleton({ variant, label }: { variant: SkeletonVariant; label: string }) {
  return (
    <div className={styles.skeleton} role="status" aria-busy="true" data-skeleton={variant}>
      <span className={styles.hidden}>{label}</span>
      {Array.from({ length: ROWS }, (_, index) => (
        <div key={index} className={`${styles.row} ${styles[variant]}`} aria-hidden="true">
          {variant === 'sync-rows' && (
            <>
              <span className={`${styles.bar} ${styles.tick}`} />
              <span className={`${styles.bar} ${styles.tag}`} />
              <span className={`${styles.bar} ${styles.clock}`} />
              <span className={`${styles.bar} ${styles.clock}`} />
              <span className={`${styles.bar} ${styles.text}`} />
            </>
          )}
          {variant === 'fill-rows' && (
            <>
              <span className={`${styles.bar} ${styles.tag}`} />
              <span className={`${styles.bar} ${styles.text}`} />
              <span className={`${styles.bar} ${styles.button}`} />
            </>
          )}
          {variant === 'terminal-facts' && (
            <>
              <span className={`${styles.bar} ${styles.label}`} />
              <span className={`${styles.bar} ${styles.value}`} />
            </>
          )}
        </div>
      ))}
    </div>
  )
}
