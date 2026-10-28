import { useMinuteNow } from '../../app/clock/useMinuteNow.ts'
import { useWords } from '../../app/locale/useWords.ts'
import * as calls from './api.ts'
import { minutesLeft, topTask } from './list.ts'
import { WAIT_WORDS } from './locale/index.ts'
import { useWaitList } from './useWaitList.ts'
import styles from './Wait.module.css'

/**
 * **The waiting list on a screen with no side column** (WAIT-1, D-791): one line at the end of the header's sessions
 * row — «انتظار: <top task> · 15′» and its one action — drawn by the header only where the side column is not. The row
 * is the sessions', reserved at one line, so nothing below moves; what does not fit is cut. Editing is the box's.
 */
export function WaitStrip() {
  const words = useWords(WAIT_WORDS)
  const now = useMinuteNow()
  const { tasks, press } = useWaitList()
  const top = topTask(tasks ?? [])
  if (top === null) return null
  const left = minutesLeft(top, now)
  const doing = top.status === 'DOING'
  return (
    <span className={styles.strip} data-wait-strip>
      <span>{words.stripLabel}</span>
      <bdi dir="auto" className={styles.stripTitle}>{top.title}</bdi>
      <span className="tabular" dir="ltr">· {left === null ? words.minutes(top.minutes) : left > 0 ? words.left(left) : words.timeUp}</span>
      {/* A word, not a design button: the row is one line of text high (the sessions' reserved line). */}
      <button type="button" className={styles.stripAction} data-wait-strip-action={doing ? 'done' : 'start'}
        onClick={() => void press(() => (doing ? calls.finishWaitTask(top.id) : calls.startWaitTask(top.id, false)), words.saveError)}>
        {doing ? words.done : words.start}
      </button>
    </span>
  )
}
