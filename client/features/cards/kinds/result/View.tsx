import { netMinor } from '../../../../../shared/money.ts'
import { CardShell, Money } from '../../../../design/index.ts'
import { clockTime } from '../../time.ts'
import type { CardViewProps } from '../types.ts'
import styles from '../shared.module.css'

/**
 * The only kind that moves the balance, and the only one that fills the rail.
 *
 * Profit and loss are separate non-negative columns — the sign lives in which column it is
 * (SPEC.md §4) — so the amount shown is whichever one is non-zero, in its own colour. A flat
 * result shows a plain zero rather than a green one.
 *
 * **The rail prints no currency**, though the props carry one. The month header states it once,
 * and repeating it down the column costs ~40px of a rail that `CardList` clips with
 * `overflow: hidden` — where the first thing to go is the leading digit of a six-figure balance,
 * silently. A balance missing a digit is not a cosmetic problem; it is a wrong number on screen.
 */
export function ResultView({ card, definition, balanceAfterMinor, actions, dateNote, media, fold }: CardViewProps) {
  // Not `profit_minor ?? 0`: a Result with no money is a row three layers refuse, and showing it as
  // a flat zero would hide that it exists. `netMinor` says so instead.
  const net = netMinor(card)

  return (
    <CardShell
      kind={definition}
      time={clockTime(card.occurred_at)}
      dateTime={card.occurred_at}
      actions={actions}
      dateNote={dateNote}
      media={media}
      fold={fold}
      amount={
        net === 0 ? (
          <Money minor={0} />
        ) : (
          <Money minor={Math.abs(net)} tone={net > 0 ? 'profit' : 'loss'} signed />
        )
      }
      balance={balanceAfterMinor === null ? undefined : <Money minor={balanceAfterMinor} />}
    >
      {card.body !== '' && (
        <p className={styles.body} dir="auto" data-prose>
          {card.body}
        </p>
      )}
    </CardShell>
  )
}
