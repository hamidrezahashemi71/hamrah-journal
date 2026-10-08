import { ticketNumber } from '../../../../../shared/schemas/primitives.ts'
import { useWords } from '../../../../app/locale/useWords.ts'
import { CardShell, Money } from '../../../../design/index.ts'
import { BrokerClock } from '../../broker-facts/BrokerFacts.tsx'
import { clockTime } from '../../time.ts'
import type { CardViewProps } from '../types.ts'
import { BALANCE_KIND_WORDS } from './locale/index.ts'
import styles from './View.module.css'

/**
 * **A deposit or a withdrawal** (`#balance`, day 23B-4) — written by a sync, never by hand.
 *
 * The amount carries its own sign in **plain** ink: money he added or took out is not a gain or a loss (D-340), so it
 * is never drawn in the profit or loss colour. It moves the rail like a result, because it moves the balance. Under the
 * header: what it was, and the broker's ticket — the same bare number his History tab shows (D-325).
 */
export function BalanceOperationView({ card, definition, balanceAfterMinor, actions, dateNote, fold }: CardViewProps) {
  const words = useWords(BALANCE_KIND_WORDS)
  const amount = card.amount_minor
  return (
    <CardShell
      kind={definition}
      time={clockTime(card.occurred_at)}
      dateTime={card.occurred_at}
      stamp={<BrokerClock stamp={card.mt5_broker_time} day={card.day} />}
      actions={actions}
      dateNote={dateNote}
      fold={fold}
      amount={amount === null ? undefined : <Money minor={amount} signed />}
      balance={balanceAfterMinor === null ? undefined : <Money minor={balanceAfterMinor} />}
    >
      <p className={styles.what} data-balance-operation>
        {amount !== null && amount < 0 ? words.withdrawal : words.deposit}
        {card.mt5_ticket !== null && <> · <bdi dir="ltr">{ticketNumber(card.mt5_ticket)}</bdi></>}
      </p>
    </CardShell>
  )
}
