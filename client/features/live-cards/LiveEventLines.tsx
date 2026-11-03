import { getCardKind } from '../../../shared/card-kinds/index.ts'
import { IMAGE_LINE_LABELS } from '../../../shared/card-revisions/labels.ts'
import { definitionFor } from '../../../shared/instrument-definition.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import type { LiveEvent } from '../../../shared/schemas/live-event.ts'
import { setupTitle } from '../../../shared/setups/index.ts'
import { useLanguage, useWords } from '../../app/locale/useWords.ts'
import { InfoHint } from '../../design/index.ts'
import { changeLine, type ValueContext } from '../card-history/lines.ts'
import { CardImages } from '../cards/images/CardImages.tsx'
import { clockTime } from '../cards/time.ts'
import { useSettingsLists } from '../settings/lists.ts'
import { LIVE_WORDS } from './locale/index.ts'
import styles from './LiveEventLines.module.css'

/**
 * **What a #live was born from, on its card** (LIVE-1) — what his save changed on the trade, field by field with its
 * values (the history's own label table and value words, so the card, its trade's history and `day.md` say it one way),
 * the screenshots it pasted, and — when its trade is filed on another day — which trade. Built by the list from the day
 * read's `live_events`, placed by the kind (D-040): the list names no kind. `media` is explicit (rule 12): the read screen
 * draws the event's screenshots large itself, so its lines come without the thumbnails (READ-1; P4).
 */
export function LiveEventLines({ card, event, instruments, media = 'thumbnails' }: {
  card: Card
  event: LiveEvent
  instruments: readonly Instrument[]
  media?: 'thumbnails' | 'none'
}) {
  const words = useWords(LIVE_WORDS)
  const language = useLanguage()
  const { setups } = useSettingsLists()
  const context: ValueContext = {
    priceScale: definitionFor(instruments, event.trade?.symbol ?? null)?.price_scale ?? null,
    setupName: (id) => { const setup = setups.find((one) => one.id === id); return setup === undefined ? null : setupTitle(setup) },
    language,
  }
  const tradeKind = getCardKind(card.kind).liveOf ?? card.kind // the fields are its trade's
  const elsewhere = event.trade !== null && event.trade.day !== card.day ? event.trade : null
  return (
    <div className={styles.event} data-live-event>
      {elsewhere !== null && <p className={styles.of} dir="auto">{words.tradeOf(elsewhere.day, clockTime(elsewhere.occurred_at))}</p>}
      {(event.changes.length > 0 || event.removed.length > 0) && (
        <ul className={styles.lines}>
          {event.changes.map((change) => {
            const line = changeLine(change, tradeKind, context)
            return (
              <li key={change.field} className={styles.line} data-live-change={change.field}>
                <span className={styles.label}>{line.label}</span>{' '}
                <bdi dir="auto">{line.from.shown}</bdi> → <bdi dir="auto">{line.to.shown}</bdi>
              </li>
            )
          })}
          {event.removed.map((image) => (
            <li key={image.path} className={styles.line}>{IMAGE_LINE_LABELS.removed[language]}{image.name === null ? '' : <>: <bdi dir="auto">{image.name}</bdi></>}</li>
          ))}
        </ul>
      )}
      {media === 'thumbnails' && event.images.length > 0 && <CardImages images={event.images} />}
    </div>
  )
}

/** **«پیش‌نویس»** — a card the journal made, not yet touched by him (P5); its hint says how it stops being one. */
export function DraftMark() {
  const words = useWords(LIVE_WORDS)
  return (
    <span className={styles.draft} data-draft-mark>
      {words.draft} <InfoHint text={words.draftHint} />
    </span>
  )
}
