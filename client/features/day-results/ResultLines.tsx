import type { ReactNode } from 'react'

import { ltr } from '../../app/locale/isolate.ts'
import type { Words } from '../../app/locale/words.ts'
import { Money } from '../../design/index.ts'
import { clockTime } from '../cards/index.ts'
import type en from './locale/en.ts'
import type { Figure, Line, Side } from './view.ts'
import styles from './DayResults.module.css'

type ResultWords = Words<typeof en>
type PairLine = Exclude<Line, { key: 'none' | 'moved' }>

/**
 * **The box's lines, drawn** (DAY-STATS-1 §2.2, D-1158) — from `dayResultsView`'s data, in its order: each line a row of
 * pairs, the name faint, the figure in its ink, isolated left to right with its sign and unit (BIDI-1's rule, D-1157); a
 * space between pairs, so the line reads as words (the gap is the line's own, a space in a flex row draws nothing).
 * Money only through `Money` (rule 1); whether there IS money here is the view's to say (`veiled`), never this file's.
 */
export function ResultLines({ lines, currency, words, onGo }: {
  lines: readonly Line[]
  currency: string
  words: ResultWords
  onGo: (cardId: string) => void
}) {
  return <>{lines.map((line) => <ResultLine key={line.key} line={line} currency={currency} words={words} onGo={onGo} />)}</>
}

function ResultLine({ line, currency, words, onGo }: { line: Line; currency: string; words: ResultWords; onGo: (cardId: string) => void }) {
  const marker = { 'data-day-results-line': line.key }
  if (line.key === 'none') return <p className={styles.quiet} {...marker}>{words.none}</p>
  if (line.key === 'moved') return <p className={styles.quiet} {...marker}>{words.movedOtherwise}</p>
  if (line.key === 'best') return <p className={styles.line} {...marker}><BestPress line={line} words={words} onGo={onGo} /></p>
  const pairs = pairsOf(line, currency, words)
  return <p className={styles.line} {...marker}>{pairs.map((pair, index) => (index === 0 ? pair : [' ', pair]))}</p>
}

function pairsOf(line: Exclude<PairLine, { key: 'best' }>, currency: string, words: ResultWords): ReactNode[] {
  const pairs: ReactNode[] = []
  const pair = (key: string, body: ReactNode, hint?: string): void => { pairs.push(<Pair key={key} hint={hint}>{body}</Pair>) }
  switch (line.key) {
    case 'trades':
      pair('trades', words.trades(count(line.trades)))
      if (line.ideas !== null) pair('ideas', words.ideas(count(line.ideas)), words.ideasHint)
      if (line.open !== null) pair('open', words.open(count(line.open)))
      break
    case 'outcomes':
      pair('wins', words.wins(count(line.wins)))
      pair('losses', words.losses(count(line.losses)))
      if (line.flat !== null) pair('flat', words.flat(count(line.flat)), words.flatHint)
      break
    case 'net':
      pair('net', line.moneyMinor === null ? words.net : <>{words.net}{' '}<NetMoney minor={line.moneyMinor} currency={currency} /></>)
      pair('r', line.r === null ? words.noR : <Fig figure={line.r} />)
      if (line.partial !== null) pair('of', words.rOf(ltr(String(line.partial.n)), ltr(String(line.partial.of))))
      break
    case 'averages':
      if (line.win !== null) sidePairs('win', words.avgWin, line.win, words, pair)
      if (line.loss !== null) sidePairs('loss', words.avgLoss, line.loss, words, pair)
      break
    case 'balance':
      pair('balance', <>
        {words.balance}{' '}
        <bdi dir="ltr" className={styles.figure} data-balance-pair><Money minor={line.startMinor} />{' → '}<Money minor={line.endMinor} currency={currency} /></bdi>
      </>)
      if (line.change !== null) pair('change', <Fig figure={line.change} />, words.changeHint)
      break
    case 'againstStart':
      pair('change', <>{words.againstStart}{' '}<Fig figure={line.change} /></>, words.changeHint)
      break
    case 'adherence':
      pair('yes', words.adherence(count(line.yes), ltr(String(line.of))))
      if (line.partly !== null) pair('partly', words.partly(ltr(String(line.partly))))
      if (line.unanswered !== null) pair('unanswered', words.unanswered(ltr(String(line.unanswered))))
      break
  }
  return pairs
}

function sidePairs(key: string, name: string, side: Side, words: ResultWords, pair: (key: string, body: ReactNode) => void): void {
  pair(key, <>{name}{' '}<Fig figure={side.r} /></>)
  if (side.partial !== null) pair(`${key}-of`, words.avgOf(ltr(String(side.partial.n)), ltr(String(side.partial.of))))
}

/** Line 7: the best trade by R, a press to its card (the feed's own: unfolded, through the filter, flashed once). */
function BestPress({ line, words, onGo }: { line: Extract<Line, { key: 'best' }>; words: ResultWords; onGo: (cardId: string) => void }) {
  const side = line.direction === null ? null : words.side[line.direction]
  const time = clockTime(line.occurredAt)
  const label = words.bestGo(side, time)
  return (
    <button type="button" className={styles.best} aria-label={label} title={label} onClick={() => { onGo(line.cardId) }} data-day-results-best={line.cardId}>
      <span className={styles.pair}>{words.best}{' '}<Fig figure={line.r} /></span>
      {' '}
      <span className={`${styles.pair} ${styles.when}`}>{side !== null && <>{side}{' '}</>}{ltr(time)}</span>
    </button>
  )
}

/** One pair: never broken, its words faint; `hint` its tooltip — said in words, not colour (law 1). */
function Pair({ hint, children }: { hint?: string | undefined; children: ReactNode }) {
  return <span className={styles.pair} title={hint}>{children}</span>
}

/** A count: emphasised, the ordinary ink — only money, R and the change wear a colour. */
const count = (n: number): ReactNode => <bdi dir="ltr" className={styles.figure}>{String(n)}</bdi>

function Fig({ figure }: { figure: Figure }) {
  const tone = figure.tone === 'plain' ? '' : ` ${styles[figure.tone]}`
  return <bdi dir="ltr" className={`${styles.figure}${tone}`} data-tone={figure.tone}>{figure.text}</bdi>
}

/** The net in money, through the one renderer of money: signed and toned by its sign, 0 plain and unsigned. */
function NetMoney({ minor, currency }: { minor: number; currency: string }) {
  return <span className={styles.figure}><Money minor={Math.abs(minor)} tone={minor > 0 ? 'profit' : minor < 0 ? 'loss' : 'plain'} signed={minor !== 0} currency={currency} /></span>
}
