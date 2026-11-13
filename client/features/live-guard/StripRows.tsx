import type { ReactNode } from 'react'

import { textOfNode } from './collapse.ts'
import styles from './AlertStrip.module.css'

/**
 * **The strip's four lines above the alerts, always drawn** (FIELD-3 item 2, D-638): the guard, the budget, the prop
 * limits, the phone and lookouts on one line, and the sizing fold. The prop line (PROP-1, D-650) leads the notices row,
 * which is empty on a day nothing is wrong — so it costs no height. Each is one line high on every day — today with its words, a past day
 * or a read still on its way blank — so the cards below start at the same height whatever the day holds (BUG-2's
 * reserved rows, D-569). A line too long for the column is cut with an ellipsis, its whole text in the tooltip.
 *
 * The attributes the lines always had (`data-guard`, `data-budget`, `data-phone`, `data-lookout`) are on what they say,
 * never on the reserved row — so "no guard line" is still no element.
 */
export function StripRows({ guard, budget, condition, survive, rules, prop, ceilings, trades, phone, lookouts, dayEnd, sizing, untagged }: {
  guard: { readonly state: string; readonly line: ReactNode } | null
  /**
   * The plan rule that fired last today (SIG-A engine, D-860): the notices row's first words — a calm line, never a
   * dialog (S5); every rule that fired is on its plan's card.
   */
  condition: { readonly condition: string; readonly line: string } | null
  budget: readonly ReactNode[]
  /** «فردا معامله می‌کنم؟» (SURVIVE-1, D-783): the notices row's first line — the guard's first question. */
  survive: { readonly line: readonly ReactNode[]; readonly state: string; readonly hint: string } | null
  /** «قوانین: N ناسازگاری» (SURVIVE-1 §4): muted, after it, while a finding is open. */
  rules: string | null
  /** The prop firm's two limits (PROP-1, D-650): the notices row's first line, with what floating means as its tooltip. */
  prop: { readonly line: ReactNode; readonly hint: string } | null
  /** The prop firm's own ceilings (PROP-2, D-676): right after PROP-1's line, a span of its own. */
  ceilings: { readonly line: ReactNode; readonly hint: string } | null
  /** «معامله n از max» (GREEN-2, Q2): after the prop line, once he has set a most. */
  trades: { readonly line: ReactNode; readonly full: boolean } | null
  phone: { readonly reader: string; readonly line: ReactNode } | null
  lookouts: readonly { readonly key: string; readonly line: ReactNode }[]
  /**
   * «پایان روز» (GREEN-3 D): today only — the button, or how the day was ended. On the sizing fold's own line, at its
   * inline end — never in a one-line row (a row is cut with an ellipsis, and a control cut in half cannot be pressed),
   * and never a line of its own (today would stand taller than any other day, D-569).
   */
  dayEnd: ReactNode
  /** PLAY-1A (D-993): today's untagged trades, once the day is ended — a row of its own under the sizing row. */
  untagged?: ReactNode
  sizing: ReactNode
}) {
  const notices: ReactNode[] = [
    ...(condition === null ? [] : [<span key="condition" data-plan-condition={condition.condition}>{condition.line}</span>]),
    ...(survive === null ? [] : [<span key="survive" data-survive={survive.state} title={survive.hint}>{survive.line.map((part, index) => <span key={index}>{part}</span>)}</span>]),
    ...(rules === null ? [] : [<span key="rules" data-rule-findings className={styles.muted}>{rules}</span>]),
    ...(prop === null ? [] : [<span key="prop" data-prop title={prop.hint}>{prop.line}</span>]),
    ...(ceilings === null ? [] : [<span key="ceilings" data-prop-ceilings title={ceilings.hint}>{ceilings.line}</span>]),
    ...(trades === null ? [] : [<span key="trades" data-trades={trades.full ? 'full' : 'open'}>{trades.line}</span>]),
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
      <div className={styles.sizingRow} data-strip-row="sizing">
        {sizing}
        {dayEnd !== null && dayEnd !== undefined && dayEnd !== false && <div className={styles.dayEnd}>{dayEnd}</div>}
      </div>
      {untagged}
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
