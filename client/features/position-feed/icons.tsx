import type { FeedEvent } from '../../../shared/position-feed/feed.ts'
import { Icon, type IconName } from '../../design/icons/index.ts'

/**
 * **One small drawing per kind of line** (FIELD-1G, D-626) — 12 px, in `currentColor`, from the pack (ICON-1, D-1049).
 * The line's tone colours them; the drawing says which kind it is.
 */
type IconOf = 'fill' | 'partial' | 'close' | 'SL' | 'TP'

const DRAWING: Readonly<Record<IconOf, IconName>> = {
  fill: 'arrowToBar',
  partial: 'halfCircle',
  close: 'square',
  SL: 'levelDown',
  TP: 'flag',
}

const iconOf = (event: FeedEvent): IconOf => (event.type === 'level' ? event.level : event.type === 'exit' ? 'partial' : event.type)

export function FeedIcon({ event }: { event: FeedEvent }) {
  return <Icon name={DRAWING[iconOf(event)]} size="feed" data-feed-icon={iconOf(event)} />
}
