import { ticketNumber } from '../../../../../shared/schemas/primitives.ts'
import { useWords } from '../../../../app/locale/useWords.ts'
import { CardShell, Money } from '../../../../design/index.ts'
import { useBalanceVeil } from '../../../day-rules/dayRules.ts'
import { Veiled } from '../../../day-rules/Veiled.tsx'
import { BrokerClock } from '../../broker-facts/BrokerFacts.tsx'
import { clockTime } from '../../time.ts'
import type { CardViewProps } from '../types.ts'
import { BALANCE_KIND_WORDS } from './locale/index.ts'
import shared from '../shared.module.css'
import styles from './View.module.css'
import { MarkedText } from '../../../text-marks/MarkedText.tsx'

/**
 * **A deposit or a withdrawal** (`#balance`, day 23B-4) — written by a sync, never by hand.
 *
 * The amount carries its own sign in **plain** ink: money he added or took out is not a gain or a loss (D-340), so it
 * is never drawn in the profit or loss colour. It moves the rail like a result, because it moves the balance. Under the
 * header: what it was, and the broker's ticket — the same bare number his History tab shows (D-325); then his own text
 * and screenshots (23B-5, D-360).
 */
export function BalanceOperationView({ card, definition, balanceAfterMinor, actions, dateNote, media, fold, marks }: CardViewProps) {
  const words = useWords(BALANCE_KIND_WORDS)
  const amount = card.amount_minor
  // G8 (D-667): the balance after today's deposit is the balance itself — «••••» while it is hidden. The amount stays.
  const veiled = useBalanceVeil(card.account_id).veiled(card.day)
  return (
    <CardShell
      kind={definition}
      time={clockTime(card.occurred_at)}
      dateTime={card.occurred_at}
      stamp={<BrokerClock stamp={card.mt5_broker_time} day={card.day} at={card.occurred_at} />}
      actions={actions}
      dateNote={dateNote}
      media={media}
      fold={fold}
      marks={marks}
      amount={amount === null ? undefined : <Money minor={amount} signed />}
      balance={balanceAfterMinor === null ? undefined : <Veiled veiled={veiled}><Money minor={balanceAfterMinor} /></Veiled>}
    >
      <p className={styles.what} data-balance-operation>
        {amount !== null && amount < 0 ? words.withdrawal : words.deposit}
        {card.mt5_ticket !== null && <> · <bdi dir="ltr">{ticketNumber(card.mt5_ticket)}</bdi></>}
      </p>
      {/* His own words on it (23B-5, D-360), as on every kind. */}
      {card.body !== '' && (
        <p className={shared.body} dir="auto" data-prose>
          <MarkedText text={card.body} marks={card.body_marks} />
        </p>
      )}
    </CardShell>
  )
}
