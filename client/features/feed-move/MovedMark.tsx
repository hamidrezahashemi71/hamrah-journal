import { attributeText } from '../../app/locale/isolate.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Icon } from '../../design/icons/index.ts'
import { Tooltip } from '../../design/index.ts'
import { FEED_MOVE_WORDS } from './locale/index.ts'
import styles from './MovedMark.module.css'

/**
 * **This card stands where he put it, not at its time** (FEED-MOVE-1, D-1184; his Q2 = A) — beside the time, in every density:
 * the pack's `moved`, in the faintest ink there is, no colour of its own. The time beside it stays the written one. Its words
 * are its name and its tooltip, on hover; it is no Tab stop.
 */
export function MovedMark() {
  const { mark } = useWords(FEED_MOVE_WORDS)
  return (
    <Tooltip text={mark}>
      <span className={styles.mark} data-moved-mark>
        <Icon name="moved" size="feed" label={attributeText(mark)} />
      </span>
    </Tooltip>
  )
}
