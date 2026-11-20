import type { ReactNode } from 'react'

import { kindFilledFrom } from '../../../shared/card-kinds/index.ts'
import { formatMinor } from '../../../shared/money.ts'
import type { HeldBack, ReconcileCause, Reconciliation } from '../../../shared/reconcile/reconcile.ts'
import { ticketNumber } from '../../../shared/schemas/primitives.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { useKindName, useKindNoun } from '../cards/kinds/index.ts'
import { RECONCILE_WORDS } from './locale/index.ts'
import styles from './Reconcile.module.css'

type Differs = Extract<Reconciliation, { state: 'differs' }>

/** A signed amount with its currency — a plus where MetaTrader holds more, so the direction is never guessed. */
export function signedAmount(minor: number, currency: string): string {
  return `${minor > 0 ? '+' : ''}${formatMinor(minor)} ${currency}`
}

/**
 * **Why the two balances differ — every cause it can prove, each naming its row and why** (day 23B-2). The money of
 * each is the amount it moves MetaTrader's side by; what they do not add up to is said as one figure, never spread
 * over them. Kinds arrive by their names from the registry (rule 7; UX-11 item 5).
 */
export function ReconcileCauses({ differs, currency }: { differs: Differs; currency: string }) {
  const words = useWords(RECONCILE_WORDS)
  const nameOf = useKindName()
  const nounOf = useKindNoun()
  const opening = kindFilledFrom('DEAL', 'opening')
  const closing = kindFilledFrom('DEAL', 'closing')
  const openingName = opening === null ? '' : nounOf(opening.id)
  const closingName = closing === null ? '' : nounOf(closing.id)
  const amount = (minor: number): string => signedAmount(minor, currency)

  const heldBack = (why: HeldBack): ReactNode => {
    switch (why) {
      case 'twin':
        return words.heldBack.twin
      case 'deleted':
        return words.heldBack.deleted
      case 'opening-unrecorded':
        return words.heldBack.openingUnrecorded(openingName)
      case 'trade-row-skipped':
        return words.heldBack.tradeRowSkipped(openingName)
      case 'opening-sum':
        return words.heldBack.openingSum
    }
  }

  const refusedWhy = (reason: string): ReactNode => {
    if (reason === 'unknown-symbol') return words.refusedWhy.unknownSymbol
    if (reason === 'fee-charged') return words.refusedWhy.fee
    if (reason === 'not-an-opening-deal') return words.refusedWhy.reversal
    return words.refusedWhy.other(reason)
  }

  const line = (cause: ReconcileCause): ReactNode => {
    const ticket = ticketNumber(cause.ticket)
    switch (cause.cause) {
      case 'unsynced':
        return (
          <>
            {words.unsynced(nameOf(cause.kind), ticket, cause.day, amount(cause.effect_minor))}
            {cause.held_back !== null && <> {heldBack(cause.held_back)}</>}
          </>
        )
      case 'refused':
        return words.refused(ticket, amount(cause.effect_minor), refusedWhy(cause.reason))
      case 'balance-operation': {
        const at = cause.broker_time.replace('T', ' ')
        return cause.effect_minor >= 0
          ? words.deposit(amount(cause.effect_minor), at, ticket)
          : words.withdrawal(amount(cause.effect_minor), at, ticket)
      }
      case 'result-differs':
        return words.resultDiffers(closingName, ticket, amount(cause.recorded_minor), amount(cause.deal_minor))
    }
  }

  return (
    <section className={styles.causes} aria-label={words.causesTitle}>
      <h4 className={styles.causesTitle}>{words.causesTitle}</h4>
      {differs.causes_unknown !== null && (
        <p className={styles.note} role="status">{words.causesUnknown[differs.causes_unknown.reason]}</p>
      )}
      {differs.causes.length > 0 && (
        <ul className={styles.list}>
          {differs.causes.map((cause) => (
            <li key={`${cause.cause}:${cause.ticket}`} data-reconcile-cause={cause.cause}>{line(cause)}</li>
          ))}
        </ul>
      )}
      <p className={styles.note} data-reconcile-unexplained={differs.unexplained_minor}>
        {differs.unexplained_minor === 0 ? words.allExplained : words.unexplained(amount(differs.unexplained_minor))}
      </p>
    </section>
  )
}
