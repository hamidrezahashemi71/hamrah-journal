import type { ReactNode } from 'react'

import { attributeText, ltr } from '../../app/locale/isolate.ts'
import type { Words } from '../../app/locale/words.ts'
import { Icon } from '../../design/icons/index.ts'
import { MtReadLine } from '../mt-read/index.ts'
import { useStartColumnFits } from '../side-column/index.ts'
import type en from './locale/en.ts'
import type { GuardNow as Now, Measure, MeasureState, Stop } from './now/guardNow.ts'
import styles from './GuardNow.module.css'

type GuardWords = Words<typeof en>

/**
 * **The guard's now, drawn** (GUARD-BOX-1 §2.2, D-1141) — one component for its three hosts: the side box, the faint
 * line's disclosure and its tooltip. Top to bottom: the stop or the pause, and R1's fact; the guard's sentence (§40);
 * the four emphasised measures; the small lines. Every marker the specs read is on the same text in every host.
 *
 * Colour for a measure's state, by his word (D-140 / D-031 amended for this box only): calm in the ordinary ink, near in
 * the warning rust with ⚠, at the edge in the danger ink with the filled alert; never green. The mark carries the state's
 * word, so it is never colour alone. The floating figure is a small line — not emphasised (ruled).
 *
 * Last, wherever the start column is not drawn, «آخرین خواندن از متاتریدر» as one line (§2.6, D-1143) — with «خواندن دوباره»
 * a button in the box and the disclosure, its words alone in the tooltip, where a button cannot be pressed (`host`, D-1148).
 */
export function GuardNow({ now, words, host }: { now: Now; words: GuardWords; host: 'box' | 'disclosure' | 'tooltip' }) {
  const start = useStartColumnFits()
  return (
    <div className={styles.now} data-guard-now>
      {now.stop !== null && <p className={styles.stop} data-guard-stop={now.stop.rule}>{stopText(now.stop, words)}</p>}
      {now.pause !== null && <p className={styles.pause} data-guard-pause>{now.pause}</p>}
      {now.limitReached && <p className={styles.fact} data-guard-limit-reached>{words.now.limitReached}</p>}
      {now.status !== null && (
        <p className={styles.sentence}>
          <span role="status" data-guard={now.status.state}>{now.status.line}</span>
        </p>
      )}
      {now.measures.map((measure) => <MeasureLine key={measure.key} measure={measure} riskSentence={now.riskSentence} words={words} />)}
      {now.small.map((line) => (
        <p key={line.key} className={styles.small} data-guard-small={line.key} {...markerOf(line.marker)} title={line.hint ?? undefined}>{line.line}</p>
      ))}
      {!start.fits && <MtReadLine press={host === 'tooltip' ? 'text' : 'button'} />}
    </div>
  )
}

function stopText(stop: Stop, words: GuardWords): ReactNode {
  if (stop.rule === 'R6') return words.now.stop.R6(String(stop.n), String(stop.max))
  if (stop.rule === 'R29') return words.now.stop.R29(stop.mood)
  if (stop.rule === 'R1') return words.now.stop.R1
  if (stop.rule === 'R9') return words.now.stop.R9
  return words.now.stop.dayEnd
}

const markerOf = (marker: readonly [string, string] | null): Record<string, string> => (marker === null ? {} : { [marker[0]]: marker[1] })

/**
 * One emphasised line, as pairs: its name faint; its figure in its state's ink, semibold, tabular, isolated, the mark
 * before it; «از» and the limit faint. The risk's tooltip is §42's whole sentence; the drawdowns' the ceilings' hint.
 */
function MeasureLine({ measure, riskSentence, words }: { measure: Measure; riskSentence: ReactNode; words: GuardWords }) {
  const { key, state, figure, limit } = measure
  const marker = key === 'left' ? { 'data-budget': '' } : key === 'trades' ? { 'data-trades': state } : { 'data-prop-ceilings': key }
  const title = key === 'left' ? attributeText(riskSentence) : key === 'trades' ? '' : words.ceiling.strip.hint
  return (
    <p className={styles.measure} data-measure={key} data-measure-state={state} {...marker} title={title === '' ? undefined : title}>
      <span className={styles.name}>{words.now[key]}</span>{' '}
      <span className={`${styles.figure} ${styles[state]}`}>
        <StateMark state={state} words={words} />{ltr(figure ?? words.now.unknownFigure)}
      </span>
      {limit !== null && <>{' '}<span className={styles.name}>{words.now.of} {ltr(limit)}</span></>}
    </p>
  )
}

/** The state's mark, 12 px, named by its word: ⚠ near and unknown, the filled alert at the edge, none when calm. */
export function StateMark({ state, words }: { state: MeasureState; words: GuardWords }) {
  if (state === 'calm') return null
  return <Icon name={state === 'edge' ? 'circleAlert' : 'warning'} size="feed" className={styles.mark} label={words.now.state[state]} data-state-mark={state} />
}
