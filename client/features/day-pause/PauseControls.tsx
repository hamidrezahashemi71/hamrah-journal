import { useCallback, useRef, useState, type ReactNode } from 'react'

import { asksBeforeResume } from '../../../shared/day-pause/rule.ts'
import type { DayClock, DayPause } from '../../../shared/schemas/day-pause.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, Dialog, IconButton, Tooltip, useToast } from '../../design/index.ts'
import { resumePause } from './api.ts'
import { DAY_PAUSE_WORDS } from './locale/index.ts'
import { earlyWords, stateLine, stateTip } from './pauseText.ts'
import { PauseMenu } from './PauseMenu.tsx'
import { usePauseNow } from './usePause.ts'
import styles from './DayPause.module.css'

/**
 * **«مکث» on the strip's end row** (PAUSE-1 §2.5, his words of 2026-11-25 15:39): in reading order the written state (while
 * paused) · pause ⇄ play (one press, two faces) — and the stop beside them, the caller's. Each press the ★'s `mark` box, named
 * for a screen reader and in its tooltip. Drawn today only, with a measured clock, on a day not ended — as «پایان روز» is.
 *
 * Its play ends the pause in force at once; **before a timed pause's end it asks one question first** (ruled) — an open
 * pause resumes with no question. After either press the keyboard lands on the press that took the place of the one pressed.
 */
export function PauseControls({ accountId, children }: { accountId: string; children?: ReactNode }) {
  const words = useWords(DAY_PAUSE_WORDS)
  const now = usePauseNow(accountId)
  // Set by a press whose face is about to change: the face named takes the focus as it mounts — and only it. Each ref is stable,
  // so a re-render of the strip (the guard's beat) never calls it again: a fresh callback per render did, and the press still on
  // screen took the hand-over before its replacement existed (his gate, 2026-12-02: the play press never focused).
  const handOver = useRef<'pause' | 'resume' | null>(null)
  const takePause = useCallback((element: HTMLButtonElement | null): void => { focusIfHanded(element, handOver, 'pause') }, [])
  const takeResume = useCallback((element: HTMLButtonElement | null): void => { focusIfHanded(element, handOver, 'resume') }, [])
  if (now === null || now.day === null || now.ended) return <>{children}</>
  const { pause } = now
  const clock = now.day.edge.clock
  return (
    <>
      {pause !== null && (
        <Tooltip text={stateTip(pause, clock, words)}>
          <span className={styles.state} data-day-pause-state={pause.span}>{stateLine(pause, clock, words)}</span>
        </Tooltip>
      )}
      <span className={styles.presses}>
        {pause === null
          ? <PauseMenu accountId={accountId} day={now.day} pressRef={takePause} onPaused={() => { handOver.current = 'resume' }} />
          : <ResumePress accountId={accountId} pause={pause} clock={clock} pressRef={takeResume} onResumed={() => { handOver.current = 'pause' }} />}
        {children}
      </span>
    </>
  )
}

/** Focus the press as it mounts when the hand-over names its face; the hand-over is spent once. */
function focusIfHanded(element: HTMLButtonElement | null, handOver: { current: 'pause' | 'resume' | null }, face: 'pause' | 'resume'): void {
  if (element === null || handOver.current !== face) return
  handOver.current = null
  element.focus()
}

function ResumePress({ accountId, pause, clock, pressRef, onResumed }: {
  accountId: string
  pause: DayPause
  clock: DayClock
  pressRef: (element: HTMLButtonElement | null) => void
  onResumed: () => void
}) {
  const words = useWords(DAY_PAUSE_WORDS)
  const say = useToast()
  const [asking, setAsking] = useState<{ readonly title: string; readonly line: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const resume = async (): Promise<void> => {
    setBusy(true)
    try {
      onResumed()
      await resumePause(accountId) // NOT_PAUSED: its time passed or another tab ended it — the row is read again either way
      setAsking(null)
    } catch {
      say({ key: 'day-pause', tone: 'error', text: words.failed.resume })
    } finally {
      setBusy(false)
    }
  }
  const press = (): void => {
    const nowMs = Date.now()
    if (asksBeforeResume(pause, nowMs)) setAsking(earlyWords(pause, clock, nowMs, words))
    else void resume()
  }
  return (
    <>
      <IconButton ref={pressRef} icon="play" size="mark" label={words.resume.name} hint={words.resume.hint} disabled={busy} data-day-pause-resume onClick={press} />
      {asking !== null && (
        <Dialog open title={asking.title} onClose={() => { setAsking(null) }}
          footer={
            <>
              {/* First in the footer: the focus as it opens, so Enter keeps the pause (ruled — a pause undone with no thought protects nothing). */}
              <Button variant="secondary" data-day-pause-stay onClick={() => { setAsking(null) }}>{words.early.stay}</Button>
              <Button variant="primary" disabled={busy} data-day-pause-resume-now onClick={() => { void resume() }}>{words.early.now}</Button>
            </>
          }>
          <p className={styles.early}>{asking.line}</p>
        </Dialog>
      )}
    </>
  )
}
