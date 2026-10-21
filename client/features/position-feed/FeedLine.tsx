import type { ReactNode } from 'react'

import type { FeedEvent } from '../../../shared/position-feed/feed.ts'
import { formatScaled } from '../../../shared/price.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Money } from '../../design/index.ts'
import { toneTag, type HistoryWords } from '../cards/kinds/trade/stops/levelHistory.ts'
import { STOP_WORDS } from '../cards/kinds/trade/stops/locale/index.ts'
import { formatLots } from '../cards/risk/format.ts'
import { Veiled } from '../day-rules/Veiled.tsx'
import { FeedIcon } from './icons.tsx'
import { FEED_WORDS } from './locale/index.ts'
import type en from './locale/en.ts'
import styles from './PositionFeed.module.css'

/** `#01` — the trade's place among the day's #trade cards, two digits as the brief writes it. */
export const feedNumber = (number: number): string => `#${String(number).padStart(2, '0')}`

/**
 * **One event, one line**: `12:31 · #01 · ▾ حد ضرر 4391.00 کمتر شد −0.66R` (FIELD-1G, D-626). The step's word and R
 * are the #trade history's own (`toneTag`), its colours the same tones; the money the result card's (`Money`, signed
 * in its tone). A press goes to the card.
 */
/** `veiled` (G8, D-667): with the balance hidden today, each close's net reads «••••». */
export function FeedLine({ event, onGo, veiled }: { event: FeedEvent; onGo: (cardId: string) => void; veiled: boolean }) {
  const words = useWords(FEED_WORDS)
  const stops = useWords(STOP_WORDS)
  const number = feedNumber(event.number)
  return (
    <li className={styles.line} data-feed-line={event.type} data-feed-tone={event.type === 'level' ? (event.tone ?? 'plain') : 'plain'}>
      <button type="button" className={styles.go} title={words.goTo(number)} onClick={() => { onGo(event.card_id) }}>
        <bdi dir="ltr" className={styles.time} data-feed-time>{event.time}</bdi>
        <bdi dir="ltr" className={styles.number} data-feed-number>{number}</bdi>
        <span className={styles.icon}><FeedIcon event={event} /></span>
        <span className={styles.value} data-feed-value>{valueOf(event, words, stops, veiled)}</span>
      </button>
    </li>
  )
}

const price = (scaled: number | null, scale: number | null): ReactNode =>
  scaled === null || scale === null ? null : <bdi dir="ltr">{formatScaled(scaled, scale)}</bdi>
function valueOf(event: FeedEvent, words: typeof en, stops: HistoryWords, veiled: boolean): ReactNode {
  const net = (minor: number): ReactNode => (
    <Veiled veiled={veiled}>{minor === 0 ? <Money minor={0} /> : <Money minor={Math.abs(minor)} tone={minor > 0 ? 'profit' : 'loss'} signed />}</Veiled>
  )
  switch (event.type) {
    case 'fill':
      return <>{event.direction === null ? null : words.side[event.direction]} {event.volume === null ? null : <bdi dir="ltr">{formatLots(event.volume)}</bdi>} {event.price_scaled === null ? null : <>{words.at} {price(event.price_scaled, event.price_scale)}</>}</>
    case 'partial':
      return <>{words.partial} <bdi dir="ltr">{formatLots(event.before - event.after)}</bdi> {words.partialOf} <bdi dir="ltr">{formatLots(event.before)}</bdi> {event.exit === null ? null : price(event.exit.price_scaled, event.exit.scale)} {net(event.net_minor)}</>
    case 'exit':
      return <>{words.exit} {event.exit === null ? null : price(event.exit.price_scaled, event.exit.scale)} {net(event.net_minor)}</>
    case 'close':
      return <>{words.closed} {event.exit === null ? null : price(event.exit.price_scaled, event.exit.scale)} {net(event.net_minor)}</>
    case 'level': {
      const tag = toneTag(event.tone, event.r_hundredths, stops)
      return (
        <>
          {words.level[event.level]} {event.price_scaled === null ? stops.removed : price(event.price_scaled, event.price_scale)}
          {tag !== null && <> <span className={styles.tag} data-feed-tag={tag.tone}>{tag.label !== null && `${tag.label} `}<bdi dir="ltr">{tag.r}</bdi></span></>}
        </>
      )
    }
  }
}
