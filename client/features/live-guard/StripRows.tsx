import type { ReactNode } from 'react'

import { textOfNode } from './collapse.ts'
import styles from './AlertStrip.module.css'

/**
 * **The strip's four lines above the alerts, always drawn** (FIELD-3 item 2, D-638): the guard, the budget, the phone
 * and lookouts on one line, and the sizing fold. Each is one line high on every day — today with its words, a past day
 * or a read still on its way blank — so the cards below start at the same height whatever the day holds (BUG-2's
 * reserved rows, D-569). A line too long for the column is cut with an ellipsis, its whole text in the tooltip.
 *
 * The attributes the lines always had (`data-guard`, `data-budget`, `data-phone`, `data-lookout`) are on what they say,
 * never on the reserved row — so "no guard line" is still no element.
 */
export function StripRows({ guard, budget, phone, lookouts, sizing }: {
  guard: { readonly state: string; readonly line: ReactNode } | null
  budget: readonly ReactNode[]
  phone: { readonly reader: string; readonly line: ReactNode } | null
  lookouts: readonly { readonly key: string; readonly line: ReactNode }[]
  sizing: ReactNode
}) {
  const notices: ReactNode[] = [
    ...(phone === null ? [] : [<span key="phone" data-phone={phone.reader}>{phone.line}</span>]),
    ...lookouts.map(({ key, line }) => <span key={key} data-lookout={key}>{line}</span>),
  ]
  return (
    <>
      <Row name="guard">
        {guard !== null && <span role="status" data-guard={guard.state}>{guard.line}</span>}
      </Row>
      <Row name="budget">
        {budget.length > 0 && (
          <span data-budget>
            {budget.map((part, index) => <span key={index}>{index > 0 ? ' ' : ''}{part}</span>)}
          </span>
        )}
      </Row>
      <Row name="notices">
        {notices.map((notice, index) => <span key={index}>{index > 0 ? ' ' : ''}{notice}</span>)}
      </Row>
      {/* The size of the next entry (5L-B2): today, while the guard watches this account. Opened, it is his to close. */}
      <div className={styles.sizingRow} data-strip-row="sizing">{sizing}</div>
    </>
  )
}

function Row({ name, children }: { name: string; children: ReactNode }) {
  const whole = textOfNode(children)
  return (
    <p className={styles.row} data-strip-row={name} title={whole === '' ? undefined : whole}>
      {children}
    </p>
  )
}
