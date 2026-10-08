import { kindFilledFrom } from '../../../../shared/card-kinds/index.ts'
import { formatMinor } from '../../../../shared/money.ts'
import type { OpeningBalanceWarning as Warning } from '../../../../shared/reconcile/opening-balance-cards.ts'
import { ticketNumber } from '../../../../shared/schemas/primitives.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { Button } from '../../../design/index.ts'
import { clockTime } from '../../cards/time.ts'
import { OPENING_BALANCE_WORDS } from './locale/index.ts'
import styles from './OpeningBalanceWarning.module.css'

/**
 * **The step between "Save" and a changed initial balance** (owner's ruling on D-357 (1), day 23B-5; D-361). Shown only
 * when the account holds `#balance` cards before its first trade: it names each, their sum and the new figure, and says
 * plainly when the two are equal — the exact-sum rule would then count that money twice. Nothing is saved until he
 * presses "Save anyway"; "Back" returns him to the form with everything he typed still in it.
 */
export function OpeningBalanceWarning({ warning, currency, busy, error, onSave, onBack }: {
  warning: Warning
  currency: string
  busy: boolean
  /** A save that failed: said here, and the warning stays — nothing he typed is lost. */
  error: string | null
  onSave: () => void
  onBack: () => void
}) {
  const words = useWords(OPENING_BALANCE_WORDS)
  const money = (minor: number) => `${formatMinor(minor)} ${currency}`
  const hashtag = kindFilledFrom('DEAL', 'balance')?.hashtag ?? ''
  return (
    <section className={styles.warning} role="alertdialog" aria-label={words.title} data-opening-balance-warning>
      <h3 className={styles.title}>{words.title}</h3>
      <p>{words.cards(hashtag)}</p>
      <ul className={styles.cards}>
        {warning.cards.map((card) => (
          <li key={card.id}>
            {words.card(`${card.day} ${clockTime(card.occurred_at)}`, card.amount_minor === null ? '' : money(card.amount_minor), card.mt5_ticket === null ? '' : ticketNumber(card.mt5_ticket))}
          </li>
        ))}
      </ul>
      <p>{words.sum(money(warning.sum_minor), money(warning.new_initial_minor))}</p>
      {warning.counted_twice && <p className={styles.twice} data-counted-twice>{words.twice}</p>}
      {error !== null && <p className={styles.twice} role="alert">{error}</p>}
      <div className={styles.actions}>
        <Button variant="secondary" disabled={busy} onClick={onSave}>{words.save}</Button>
        <Button variant="ghost" disabled={busy} onClick={onBack}>{words.back}</Button>
      </div>
    </section>
  )
}
