import { useEffect, useState } from 'react'

import type { WaitTask } from '../../../shared/schemas/wait-task.ts'
import { useErrorText } from '../../app/locale/useWords.ts'
import { useResource } from '../../app/useResource.ts'
import { useToast } from '../../design/index.ts'
import { readWaitTasks } from './api.ts'

/** Said by the box and the narrow line whenever a press changed the list: each re-reads what the server holds. */
export const WAIT_CHANGED = 'hamrah:wait-changed'

/**
 * **The waiting list as the server holds it** (WAIT-1, D-785) — read once, re-read when either view changes it, and
 * replaced by each press's answer (every answer is the whole list). A failed press keeps the list on screen and says so
 * in a toast (D-818), from either view.
 */
export function useWaitList() {
  const [version, setVersion] = useState(0)
  const read = useResource((signal) => readWaitTasks(signal), [version])
  const [answer, setAnswer] = useState<WaitTask[] | null>(null)
  const errorText = useErrorText()
  const say = useToast()

  useEffect(() => {
    const reread = (): void => { setAnswer(null); setVersion((was) => was + 1) }
    window.addEventListener(WAIT_CHANGED, reread)
    return () => { window.removeEventListener(WAIT_CHANGED, reread) }
  }, [])

  /** One press: its answer is the list now; the other view is told to read it too. */
  async function press(write: () => Promise<WaitTask[]>, fallback: string): Promise<boolean> {
    try {
      setAnswer(await write())
      window.dispatchEvent(new Event(WAIT_CHANGED))
      return true
    } catch (cause: unknown) {
      say({ key: 'wait', tone: 'error', text: errorText(cause, fallback) })
      return false
    }
  }

  return { tasks: answer ?? read.data, loadError: read.error, press }
}
