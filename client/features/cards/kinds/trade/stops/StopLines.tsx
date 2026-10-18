import type { ReactNode } from 'react'

import { definitionFor } from '../../../../../../shared/instrument-definition.ts'
import { formatScaled } from '../../../../../../shared/price.ts'
import type { Card } from '../../../../../../shared/schemas/card.ts'
import type { Instrument } from '../../../../../../shared/schemas/instrument.ts'
import { useWords } from '../../../../../app/locale/useWords.ts'
import { LevelHistory } from './LevelHistory.tsx'
import { useLevelMoves } from './levelMoves.ts'
import { STOP_WORDS } from './locale/index.ts'
import { durationText, stopLinesOf, type StopLine } from './stopLines.ts'
import styles from './StopLines.module.css'

/**
 * **A `#trade`'s stops, each under its own label** (day 23C-2, Addendum A, D-375): "stop when set" with who saw it set
 * and the time it went without one; "seen at startup"; "stop at close", which may differ. Risk and R:R are the position
 * line's, from the stop when set; nothing here feeds them. No line is drawn for columns that are all null.
 *
 * Under «حد ضرر اولیه», each move of the stop and then of the target, in R (STOP-HIST-1) — while the position is open
 * too: the live guard keeps the recorder's lines as they come.
 */
export function StopLines({ card, instruments }: { card: Card; instruments: readonly Instrument[] }) {
  const words = useWords(STOP_WORDS)
  const instrument = definitionFor(instruments, card.symbol)
  const lines = stopLinesOf(card)
  const moves = useLevelMoves(card.mt5_position_ticket)
  if (instrument === null || (lines.length === 0 && moves.length === 0)) return null
  const history = (level: 'SL' | 'TP'): ReactNode => <LevelHistory key={level} trade={card} moves={moves} level={level} priceScale={instrument.price_scale} />
  const price = (scaled: number): ReactNode => <bdi dir="ltr">{formatScaled(scaled, instrument.price_scale)}</bdi>

  const pair = (line: Extract<StopLine, { line: 'startup' | 'close' }>): ReactNode => (
    <>
      {line.stop !== null && <span>{words.stop} {price(line.stop)}</span>}
      {line.target !== null && <span>{words.target} {price(line.target)}</span>}
    </>
  )
  // The close line names each value whole — «حد ضرر هنگام بستن · حد سود هنگام بستن» (§72 Q3, D-610), as the history does.
  const closePair = (line: Extract<StopLine, { line: 'startup' | 'close' }>): ReactNode => (
    <>
      {line.stop !== null && <span><span className={styles.label}>{words.atClose}</span> {price(line.stop)}</span>}
      {line.stop !== null && line.target !== null && <span aria-hidden="true">·</span>}
      {line.target !== null && <span><span className={styles.label}>{words.targetAtClose}</span> {price(line.target)}</span>}
    </>
  )

  return (
    <ul className={styles.lines} data-stop-lines>
      {lines.length === 0 || lines[0]?.line !== 'when-set' ? [history('SL'), history('TP')] : null}
      {lines.map((line) => [
        <li key={line.line} className={styles.line} data-stop-line={line.line} dir="auto">
          {line.line === 'when-set' ? (
            <>
              <span className={styles.label}>{words.whenSet}</span>
              {price(line.stop)}
              <span className={styles.label}>{words.source[line.source]}</span>
              {line.seconds !== null && <span>{words.withoutStop(`${line.approximate ? '≈ ' : ''}${durationText(line.seconds, words.units)}`)}</span>}
            </>
          ) : (
            <>
              {line.line === 'startup' ? <><span className={styles.label}>{words.startup}</span>{pair(line)}</> : closePair(line)}
              {line.line === 'close' && <span className={styles.note}>{words.atCloseNote}</span>}
            </>
          )}
        </li>,
        line.line === 'when-set' && [history('SL'), history('TP')],
      ])}
    </ul>
  )
}
