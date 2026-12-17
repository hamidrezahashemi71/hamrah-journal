import type { ReactNode } from 'react'

import styles from './GateLine.module.css'

/**
 * **One ✓ / ⚠ / ✖ gate row** — the sizing panel's (GREEN-2's Q1 and day-end rows, GREEN-3's ⚠) and, since EXEC-1, the
 * send dialog's S1–S10, and since TERM-1 the «متاتریدر» checklist's rows: one row, one look, so a gate reads the same wherever it stands. Moved out of `SizingPanel.tsx`
 * when the dialog needed it (scope-warden on EXEC-1: extend the row, no second look-alike). `pass` is the send
 * dialog's: the sizing panel shows only what stands in the way.
 *
 * The mark (✓ ✖ ⚠) is part of the copy, never drawn here. `gate` names the attribute the e2e specs find it by.
 */
export type GateMark = 'shut' | 'warn' | 'pass'

interface GateLineProps {
  readonly mark: GateMark
  readonly gate: { readonly attribute: 'data-sizing-gate' | 'data-send-gate' | 'data-send-condition' | 'data-send-warning' | 'data-plan-gate' | 'data-check-row'; readonly value: string }
  readonly children: ReactNode
}

const CLASS: Readonly<Record<GateMark, string | undefined>> = { shut: styles.shut, warn: styles.warn, pass: styles.pass }

export function GateLine({ mark, gate, children }: GateLineProps) {
  return (
    <p className={CLASS[mark]} role="status" data-gate-mark={mark} {...{ [gate.attribute]: gate.value }}>
      {children}
    </p>
  )
}
