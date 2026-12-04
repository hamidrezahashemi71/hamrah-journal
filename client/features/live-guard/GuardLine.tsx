import { useDirection } from '@radix-ui/react-direction'
import { useState, type ReactNode } from 'react'

import { ltr } from '../../app/locale/isolate.ts'
import { useWords } from '../../app/locale/useWords.ts'
import type { Words } from '../../app/locale/words.ts'
import { Tooltip } from '../../design/Tooltip.tsx'
import { useSideColumnFits } from '../side-column/index.ts'
import { GUARD_NOW_OPEN_KEY } from './guardFolds.ts'
import { GuardNow, StateMark } from './GuardNow.tsx'
import type en from './locale/en.ts'
import { LIVE_GUARD_WORDS } from './locale/index.ts'
import { shareText, type GuardNow as Now } from './now/guardNow.ts'
import { useGuardNow } from './now/useGuardNow.ts'
import strip from './AlertStrip.module.css'
import styles from './GuardLine.module.css'

type GuardWords = Words<typeof en>

function readShown(): boolean {
  try {
    return window.localStorage.getItem(GUARD_NOW_OPEN_KEY) === 'open'
  } catch {
    return false
  }
}

function writeShown(shown: boolean): void {
  try {
    window.localStorage.setItem(GUARD_NOW_OPEN_KEY, shown ? 'open' : 'folded')
  } catch {
    // The browser refused: it still opens and folds, and is folded again on the next load.
  }
}

/**
 * **«وضعیت روز» keeps one faint line of the guard** (GUARD-BOX-1 §2.3, ruled 2026-11-23 15:38; D-1141): a reserved row
 * (`data-strip-row="guard"`), one line high on every day and blank on a past day — the risk left as the share of today's
 * budget (the rail's own figure), the trades when he set a most, and the guard in two words. Faint; colour only at the
 * edge. It does not repeat what the end row under it says (the pause, «پایان روز» — PAUSE-1 point 8).
 *
 * While the side column is drawn the box is beside it, and the line is plain text. While it is not, the line is a
 * button: hovering or focusing it shows the guard's now in a tooltip, pressing it opens the same now in place under the
 * line — the cards move down by his own press, as the alerts' fold does.
 */
export function GuardLine({ accountId, today, currency, noInstrument }: { accountId: string; today: string; currency: string; noInstrument: boolean }) {
  const words = useWords(LIVE_GUARD_WORDS)
  const now = useGuardNow({ accountId, today, currency, noInstrument })
  const { fits } = useSideColumnFits()
  const rtl = useDirection() === 'rtl'
  const [shown, setShown] = useState(readShown)
  const pairs = now === null || now.word === null ? null : <FaintPairs now={now} words={words} />
  const press = !fits && now !== null && pairs !== null
  const toggle = (): void => {
    writeShown(!shown)
    setShown(!shown)
  }
  const marks = { 'data-guard-line': '', 'data-guard-word': now?.word?.key }
  return (
    <>
      <div className={strip.row} data-strip-row="guard">
        {pairs !== null && !press && <span className={styles.faint} {...marks}>{pairs}</span>}
        {press && (
          <Tooltip text={shown ? words.now.faint.close : <GuardNow now={now} words={words} />}>
            <button type="button" className={styles.faintPress} aria-expanded={shown} aria-label={shown ? words.now.faint.close : words.now.faint.open} onClick={toggle}>
              <span className={strip.chevron} aria-hidden="true">{shown ? '▾' : rtl ? '◂' : '▸'}</span>
              <span className={styles.faint} {...marks}>{pairs}</span>
            </button>
          </Tooltip>
        )}
      </div>
      {press && shown && <div className={styles.disclosure} data-guard-disclosure><GuardNow now={now} words={words} /></div>}
    </>
  )
}

/** The faint line's pairs: the risk left, the trades, the guard in two words — each name faint, its figure beside it. */
export function FaintPairs({ now, words }: { now: Now; words: GuardWords }) {
  const pairs: ReactNode[] = []
  const { rail, word } = now
  if (rail.shows !== 'none') {
    const state = rail.shows === 'share' ? rail.state : 'unknown'
    pairs.push(<Pair key="left" name={words.now.left} figure={rail.shows === 'share' ? shareText(rail.share) : words.now.unknownFigure} edge={state === 'edge'} mark={state} words={words} />)
  }
  const trades = now.measures.find((measure) => measure.key === 'trades')
  if (trades !== undefined) { // set but not read: «?», never dropped (A3)
    const after = trades.limit === null ? undefined : <>{words.now.of} {ltr(trades.limit)}</>
    pairs.push(<Pair key="trades" name={words.now.trades} figure={trades.figure ?? words.now.unknownFigure} after={after} edge={trades.state === 'edge'} mark={trades.state} words={words} />)
  }
  if (word !== null) {
    pairs.push(word.key === 'watching'
      ? <Pair key="word" name={words.now.faint.watching} figure={word.at} edge={false} mark="calm" words={words} />
      : <span key="word" className={styles.pair}>{words.now.faint[word.key]}</span>)
  }
  return <>{pairs.map((pair, index) => (index === 0 ? pair : [' ', pair]))}</>
}

/** One pair of the faint line; at the edge — only there — its figure takes the danger ink and the filled alert. */
function Pair({ name, figure, after, edge, mark, words }: {
  name: string
  figure: string
  after?: ReactNode
  edge: boolean
  mark: 'calm' | 'near' | 'edge' | 'unknown'
  words: GuardWords
}) {
  return (
    <span className={styles.pair} data-faint-state={mark}>
      {name}{' '}
      <span className={edge ? styles.faintEdge : undefined}>{edge && <StateMark state="edge" words={words} />}{ltr(figure)}</span>
      {after !== undefined && <>{' '}{after}</>}
    </span>
  )
}
