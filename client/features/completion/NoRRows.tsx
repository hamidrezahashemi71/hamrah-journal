import { useState } from 'react'

import type { Completion, NoRRow } from '../../../shared/schemas/completion.ts'
import { formatMinor } from '../../../shared/money.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Money } from '../../design/index.ts'
import { signedR } from '../cards/kinds/trade/outcome/excursionText.ts'
import { clockTime } from '../cards/time.ts'
import { jalaliDayLabel } from '../journal/jalali.ts'
import { PLAY_WORDS } from '../plays/locale/index.ts'
import { COMPLETION_WORDS } from './locale/index.ts'
import { TypedRiskBox, TypedRiskStrip, type Typed } from './TypedRiskBox.tsx'
import styles from './Completion.module.css'

/**
 * **The range's closed trades with no R from a stop — each cause, and a risk typed afterwards** (PLAYS-1C, D-1002; his
 * PLAY-1A Q1, PLAYS-1B Q2–Q4). A row says enough to recognise the trade (its day in both calendars, time, side, symbol,
 * entry, net) and why it has no R in words. Untyped, it takes his risk in money once (`TypedRiskBox`, the R previewed as
 * he types); typed, it reads «ریسک بعداً وارد شد: 50.00 USD · −1.20R · 14:02» — on this screen only, never on the card.
 *
 * What a press or its undo left is drawn at once (`shown`), before the read that brings it; the strip of the last press
 * gives its fifteen seconds to take it back.
 */
export function NoRSection({ completion }: { readonly completion: Completion }) {
  const words = useWords(COMPLETION_WORDS).noR
  // What a press left, over the read it was made against only: the read that follows it wins (reviewer pass 2, note 1).
  const [shown, setShown] = useState<{ readonly against: Completion; readonly rows: ReadonlyMap<string, NoRRow['typed']> }>({ against: completion, rows: new Map() })
  const [strip, setStrip] = useState<Typed | null>(null)
  const pressed = shown.against === completion ? shown.rows : new Map<string, NoRRow['typed']>()
  const show = (cardId: string, typed: NoRRow['typed']): void => { setShown({ against: completion, rows: new Map(pressed).set(cardId, typed) }) }
  const rows = completion.no_r.map((row) => (pressed.has(row.card_id) ? { ...row, typed: pressed.get(row.card_id) ?? null } : row))
  const count = words.count(rows.length, rows.filter((row) => row.typed !== null).length)
  return (
    <section className={styles.section} aria-label={count} data-no-r>
      <p className={styles.count} data-no-r-count={rows.length}>{count}</p>
      {rows.length === 0 ? <p className={styles.quiet} data-no-r-empty>{words.empty}</p> : (
        <>
          <p className={styles.quiet}>{words.hint}</p>
          <ul className={styles.rows} data-no-r-rows>
            {rows.map((row) => (
              <li key={row.card_id} className={styles.row} data-no-r-row={row.card_id}>
                <NoRFacts row={row} currency={completion.currency} />
                {row.typed === null
                  ? <TypedRiskBox accountId={completion.account_id} currency={completion.currency} row={row} onTyped={(typed) => { show(row.card_id, typed); setStrip(typed) }} />
                  : <p className={styles.typed} data-no-r-typed>{words.typed(`${formatMinor(row.typed.risk_minor)} ${completion.currency}`, signedR(row.typed.r_hundredths), clockTime(row.typed.at))}</p>}
              </li>
            ))}
          </ul>
        </>
      )}
      {strip !== null && (
        <TypedRiskStrip
          key={strip.card_id} accountId={completion.account_id} currency={completion.currency} typed={strip}
          onUndone={() => { show(strip.card_id, null); setStrip(null) }} onClosed={() => { setStrip(null) }}
        />
      )}
    </section>
  )
}

/** The row's facts — the play rows' quiet line (`RowFacts`), with the net and the cause in words (law 1). */
export function NoRFacts({ row, currency }: { readonly row: NoRRow; readonly currency: string }) {
  const words = useWords(COMPLETION_WORDS).noR
  const plays = useWords(PLAY_WORDS)
  const net = row.net_minor
  return (
    <p className={styles.facts}>
      <bdi className="tabular" dir="ltr">{row.journal_day}</bdi>
      <span>{jalaliDayLabel(row.journal_day)}</span>
      <bdi className="tabular" dir="ltr">{clockTime(row.occurred_at)}</bdi>
      {row.direction !== null && <span>{plays.side[row.direction]}</span>}
      {row.symbol !== null && <bdi dir="ltr">{row.symbol}</bdi>}
      {row.entry !== null && <bdi className="tabular" dir="ltr">{row.entry}</bdi>}
      <span className={styles.result}><Money minor={Math.abs(net)} tone={net > 0 ? 'profit' : net < 0 ? 'loss' : 'plain'} signed={net !== 0} currency={currency} /></span>
      <span className={styles.result} data-no-r-cause={row.cause}>{words.cause[row.cause]}</span>
    </p>
  )
}
