import { useState } from 'react'

import { ACTOR_LABELS, IMAGE_LINE_LABELS } from '../../../shared/card-revisions/labels.ts'
import { definitionFor } from '../../../shared/instrument-definition.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { CardImage } from '../../../shared/schemas/card-image.ts'
import type { CardRevision, RevisionImage } from '../../../shared/schemas/card-revision.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { setupTitle } from '../../../shared/setups/index.ts'
import { useLanguage, useWords } from '../../app/locale/useWords.ts'
import { useResource } from '../../app/useResource.ts'
import { useSettingsLists } from '../settings/lists.ts'
import { useDateVeil } from '../sim/dateVeil.ts'
import { readRevisions } from './api.ts'
import { changeLine, revisionStamp, type SideText, type ValueContext } from './lines.ts'
import { HISTORY_WORDS } from './locale/index.ts'
import styles from './CardHistory.module.css'

interface CardHistoryProps {
  readonly card: Card
  /** Saves after the creation — the day read's `revision_counts`. The list is read when opened, and again when this moves. */
  readonly count: number
  /** The card's images now: an added image still on the card shows its thumbnail. */
  readonly images: readonly CardImage[]
  readonly instruments: readonly Instrument[]
}

/**
 * **«تاریخچهٔ ویرایش (N)» at a card's foot** (FIELD-1E, his brief, D-606) — collapsed, read only when opened, newest
 * first. Drawn by `CardList` for every kind alike, and only for a card some save changed after its creation; a card
 * with only revision 0 shows nothing new. Read-only: nothing here puts a value back (D-601). `data-own-click`, so a
 * press inside it never opens the card's form.
 */
export function CardHistory({ card, count, images, instruments }: CardHistoryProps) {
  const words = useWords(HISTORY_WORDS)
  const [open, setOpen] = useState(false)
  return (
    <details className={styles.history} data-own-click data-card-history onToggle={(event) => { setOpen(event.currentTarget.open) }}>
      <summary className={styles.summary}>{words.title(count)}</summary>
      {open && <HistoryList card={card} count={count} images={images} instruments={instruments} />}
    </details>
  )
}

function HistoryList({ card, count, images, instruments }: CardHistoryProps) {
  const words = useWords(HISTORY_WORDS)
  const language = useLanguage()
  const { setups } = useSettingsLists()
  const revisions = useResource((signal) => readRevisions(card.id, signal), [card.id, count])
  if (revisions.error !== null) return <p className={styles.note}>{words.loadError}</p>
  if (revisions.data === null) return <p className={styles.note}>{words.loading}</p>

  const context: ValueContext = {
    priceScale: definitionFor(instruments, card.symbol)?.price_scale ?? null,
    setupName: (id) => { const setup = setups.find((one) => one.id === id); return setup === undefined ? null : setupTitle(setup) },
    language,
  }
  const edits = revisions.data.filter((revision) => revision.seq > 0)
  return (
    <ol className={styles.list}>
      {edits.map((revision) => <RevisionItem key={revision.id} card={card} revision={revision} images={images} context={context} />)}
    </ol>
  )
}

function RevisionItem({ card, revision, images, context }: { card: Card; revision: CardRevision; images: readonly CardImage[]; context: ValueContext }) {
  const actor = ACTOR_LABELS[revision.actor][context.language]
  // A random SIM day names no date while it is played (§86).
  const veiled = useDateVeil() !== null
  return (
    <li className={styles.revision} data-revision={revision.seq} data-actor={revision.actor}>
      <div className={styles.head}>
        <time className={styles.time} dateTime={revision.at} dir="ltr">{revisionStamp(revision.at, veiled)}</time>
        <span className={styles.actor} data-actor-badge={revision.actor}>{actor}</span>
      </div>
      <ul className={styles.lines}>
        {revision.changes.map((change) => {
          const line = changeLine(change, card.kind, context)
          return (
            <li key={change.field} className={styles.line} data-change={change.field}>
              <span className={styles.label}>{line.label}</span>
              <Side side={line.from} />
              <span className={styles.arrow} aria-hidden="true">{context.language === 'fa' ? '←' : '→'}</span>
              <Side side={line.to} />
            </li>
          )
        })}
        {revision.images_added.map((image) => (
          <ImageLine key={`+${image.path}`} image={image} label={IMAGE_LINE_LABELS.added[context.language]} thumb={thumbOf(images, image)} added />
        ))}
        {revision.images_removed.map((image) => (
          <ImageLine key={`-${image.path}`} image={image} label={IMAGE_LINE_LABELS.removed[context.language]} thumb={null} added={false} />
        ))}
      </ul>
    </li>
  )
}

function Side({ side }: { side: SideText }) {
  return <bdi dir="auto" className={styles.value} title={side.full ?? undefined}>{side.shown}</bdi>
}

/** «تصویر اضافه شد» with its thumbnail while it is still on the card; «تصویر حذف شد» with its name — its file is gone. */
function ImageLine({ image, label, thumb, added }: { image: RevisionImage; label: string; thumb: string | null; added: boolean }) {
  return (
    <li className={styles.line} data-image-line={added ? 'added' : 'removed'}>
      <span className={styles.label}>{label}</span>
      {thumb !== null && <img className={styles.thumb} src={`/media/${thumb}`} alt="" loading="lazy" decoding="async" />}
      {image.name !== null && <bdi dir="auto" className={styles.value}>{image.name}</bdi>}
    </li>
  )
}

function thumbOf(images: readonly CardImage[], image: RevisionImage): string | null {
  const held = images.find((one) => one.file_path === image.path)
  return held === undefined ? null : (held.thumb_path ?? held.file_path)
}
