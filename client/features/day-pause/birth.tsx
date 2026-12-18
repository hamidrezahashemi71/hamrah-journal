import { useEffect, useState, type ReactElement } from 'react'

import { kindsRefusedWhilePaused } from '../../../shared/card-kinds/while-paused.ts'
import type { CardKindId } from '../../../shared/card-kinds/types.ts'
import { PauseSpanSchema } from '../../../shared/schemas/day-pause.ts'
import { ApiRefusal } from '../../app/errors.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Tooltip } from '../../design/index.ts'
import { DAY_RULES_CHANGED } from '../day-rules/index.ts'
import { DAY_PAUSE_WORDS } from './locale/index.ts'
import { birthSentence } from './pauseText.ts'
import { usePauseNow } from './usePause.ts'

/**
 * **Every door of a new plan, shut while the day is paused** (PAUSE-1 §2.3, his ruling of 2026-11-25 15:42: "every way a plan
 * is born is shut while paused"; D-1124). The page's half of the server's one refusal (D-1120): each press that would open a
 * new plan reads the ONE sentence here and draws itself `aria-disabled`, its tooltip saying why — never hidden, never a toast
 * (law 2: the state is on the page). The pause's own timer opens them again at its minute, with no reload.
 */

/** The sentence a shut door says — «روز تا 14:30 بروکر در مکث است — …» — or null while no pause is in force. */
export function usePlanBirth(accountId: string | null): string | null {
  const words = useWords(DAY_PAUSE_WORDS)
  const now = usePauseNow(accountId)
  return now === null || now.day === null || now.pause === null ? null : birthSentence(now.pause, now.day.edge.clock, words)
}

/**
 * **The fast plan's way in** (FAST-PLAN-1, D-1213): shut while paused with every door of a new plan — and once his day is over, with
 * the day's own end said: its last press is a send, and nothing is sent until the trading day ends. Null: open.
 */
export function useFastPlanBirth(accountId: string | null): string | null {
  const words = useWords(DAY_PAUSE_WORDS)
  const paused = usePlanBirth(accountId)
  const ended = usePauseNow(accountId)?.ended === true
  return paused ?? (ended ? words.birth.ended : null)
}

const NONE: ReadonlyMap<CardKindId, string> = new Map()

/** The kinds shut now, each with why — the bar's and the digit's; empty while not paused. The registry's variant, no kind named. */
export function useShutKinds(accountId: string | null): ReadonlyMap<CardKindId, string> {
  const sentence = usePlanBirth(accountId)
  return sentence === null ? NONE : new Map(kindsRefusedWhilePaused().map((kind) => [kind, sentence]))
}

/** A shut press's tooltip: the sentence, on hover and on focus — the press keeps its Tab stop so the tooltip can say it. */
export function ShutTip({ shut, children }: { shut: string | null; children: ReactElement }) {
  return shut === null ? children : <Tooltip text={shut}>{children}</Tooltip>
}

/** A write the server refused because the day is paused — 409 `{ refused: 'PAUSED', until }` (D-1120). */
export function isPausedRefusal(cause: unknown): cause is ApiRefusal {
  return cause instanceof ApiRefusal && cause.refused === 'PAUSED'
}

/** The plan form's door: whether a save is shut now, the action row's line, and how a 409 `PAUSED` is taken in. */
export interface FormBirth {
  readonly shut: boolean
  /** The sentence and «متن شما نگه داشته می‌شود.» — while paused, or after a refusal the page did not see coming. */
  readonly line: string | undefined
  /** Takes a refused save that was the pause's, said in the line (the rules read again); false for any other failure. */
  readonly held: (cause: unknown) => boolean
}

/**
 * **The plan form's door** (PAUSE-1 §2.3, D-1124) — `accountId` null when the form does not make a new plan of a kind a pause
 * shuts (an edit, another kind): then nothing is shut and only a refusal could ever be said. A refusal's line lasts until the
 * pause the rules then show has ended.
 */
export function useFormBirth(accountId: string | null): FormBirth {
  const words = useWords(DAY_PAUSE_WORDS)
  const sentence = usePlanBirth(accountId)
  const refusalText = usePausedRefusalText(accountId)
  const [refused, setRefused] = useState<string | null>(null)
  useEffect(() => { if (sentence === null) setRefused(null) }, [sentence])
  const said = sentence ?? refused
  return {
    shut: sentence !== null,
    line: said === null ? undefined : `${said} ${words.birth.kept}`,
    held: (cause) => {
      if (!isPausedRefusal(cause)) return false
      setRefused(refusalText(cause))
      window.dispatchEvent(new Event(DAY_RULES_CHANGED)) // the doors close themselves at the read
      return true
    },
  }
}

/**
 * **The sentence of a refusal the page did not see coming** — another tab paused, or a pause began while a form was open: from
 * the refusal's own `until`, on the day's clock the rules last named. The doors close themselves at the next read of the rules.
 */
export function usePausedRefusalText(accountId: string | null): (cause: ApiRefusal) => string {
  const words = useWords(DAY_PAUSE_WORDS)
  const now = usePauseNow(accountId)
  return (cause) => {
    const until = cause.detail.until
    const span = typeof until === 'object' && until !== null && 'span' in until ? PauseSpanSchema.safeParse(until.span) : null
    const endsAt = typeof until === 'object' && until !== null && 'ends_at' in until && typeof until.ends_at === 'string' ? until.ends_at : null
    if (span?.success !== true || endsAt === null || now?.day == null) return words.birth.open
    return birthSentence({ span: span.data, ends_at: endsAt }, now.day.edge.clock, words)
  }
}
