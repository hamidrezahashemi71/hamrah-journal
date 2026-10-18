import { useState, type ReactNode } from 'react'

import { Dialog } from './Dialog.tsx'
import styles from './RecentChanges.module.css'

/** How many of the day's changes the panel shows before «همه (N)» (owner's brief: the last 3). */
const SHOWN = 3

export interface ChangeRow {
  readonly key: string
  readonly content: ReactNode
}

/**
 * **The header's two histories, collapsed by default** (FIELD-1F, D-614): «تاریخچهٔ کانتکست ▸» and «حال و هوا ▸». Two
 * callers and no third (scope-warden), so the API is only theirs: a disclosure button — `aria-expanded`, its panel by
 * `aria-controls` — and the panel, kept apart so the header lays both buttons on one line and stacks the opened panels
 * under it. Nothing is remembered: every load starts collapsed.
 */
export function DisclosureButton({ open, controls, onToggle, children, ...data }: {
  open: boolean
  controls: string
  onToggle: () => void
  children: ReactNode
} & Record<`data-${string}`, string>) {
  return (
    <button type="button" className={styles.disclosure} aria-expanded={open} aria-controls={controls} onClick={onToggle} {...data}>
      {children} <span aria-hidden="true">{open ? '▾' : '▸'}</span>
    </button>
  )
}

/**
 * **One opened history: the latest three, newest first, and «همه (N)»** — the day's whole list in a dialog, which Esc
 * and × close (D-574). `rows` is every change of the day, newest first; an empty day says `empty`, muted.
 */
export function RecentChanges({ id, label, rows, empty, allLabel, dialogTitle, ...data }: {
  id: string
  label: string
  rows: readonly ChangeRow[]
  empty: ReactNode
  allLabel: string
  dialogTitle: string
} & Record<`data-${string}`, string>) {
  const [all, setAll] = useState(false)
  const list = (shown: readonly ChangeRow[]): ReactNode => (
    <ol className={styles.list}>
      {shown.map((row) => <li key={row.key} className={styles.row} data-change-row>{row.content}</li>)}
    </ol>
  )
  // The dialog beside the panel, never in it: a closed `<dialog>` is still in the DOM, and its words are not the panel's.
  return (
    <>
      <section id={id} className={styles.panel} aria-label={label} {...data}>
        {rows.length === 0 ? <p className={styles.empty}>{empty}</p> : list(rows.slice(0, SHOWN))}
        {rows.length > SHOWN && (
          <button type="button" className={styles.all} onClick={() => { setAll(true) }} data-change-all>{allLabel}</button>
        )}
      </section>
      <Dialog open={all} title={dialogTitle} onClose={() => { setAll(false) }}>
        {all && list(rows)}
      </Dialog>
    </>
  )
}
