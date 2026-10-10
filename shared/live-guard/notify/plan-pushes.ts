import { PUSH_UNSENT } from '../../schemas/alert-push.ts'
import { coalesce, type PushAlert } from './push-text.ts'
import { LINE_TTL_SECONDS, parseReader, type QueueLine } from './queue-line.ts'

/**
 * **What to do about the alerts still on their way to his phone** (5L-A-2, D-396). Pure: the open pushes, the
 * recorder's state and the queue as it stands in; what to mark and the one line to write out.
 *
 * - **MetaTrader allows a push twice a second and ten times a minute**, and may switch the function off for a
 *   terminal that goes over (MQL5 reference, `SendNotification`). So the journal writes **at most one line a tick and
 *   eight in any minute**, and every alert waiting at that moment goes into that one line. An alert that finds the
 *   minute full waits for the next line; none is dropped.
 * - **A line lives ten minutes.** One the EA never acknowledged is then given up as unsent — shown, never retried, so
 *   nothing stale reaches him after a reconnect.
 * - **No recorder, no queue.** With no recorder ever seen for the login (an account where expert advisors are
 *   forbidden) an alert is unsent at once, for that reason. With a recorder that has stopped answering it waits its
 *   ten minutes first: a terminal being restarted is back well inside them.
 */

/** `answering` — a heartbeat in the last half minute; `silent` — one, but old; `never` — no recorder file for the login. */
export type ReaderState = 'answering' | 'silent' | 'never'

export const READER_FRESH_SECONDS = 30
export const LINES_PER_MINUTE = 8
/** How long past a line's `not_after` its acknowledgement is still waited for: the EA may send in the last second. */
export const ACK_GRACE_SECONDS = 30

/** `heartbeat` is the reader file's text, or null when there is no such file. */
export function readerState(heartbeat: string | null, nowUnix: number): ReaderState {
  if (heartbeat === null) return 'never'
  const at = parseReader(heartbeat)
  return at !== null && nowUnix - at < READER_FRESH_SECONDS && at - nowUnix < READER_FRESH_SECONDS ? 'answering' : 'silent'
}

export interface OpenPush {
  readonly alert_id: string
  readonly state: 'pending' | 'queued'
  readonly line_id: string | null
  /** When the alert fired, and when its push last changed state — UTC seconds. */
  readonly fired_unix: number
  readonly updated_unix: number
  readonly alert: PushAlert
}

export interface PushPlan {
  /** Queued lines given up: never acknowledged, and past their time. */
  readonly expiredLines: readonly string[]
  /** Pending alerts that will not be queued, each with its reason. */
  readonly unsent: readonly { readonly alert_id: string; readonly error_code: number }[]
  /** The one line to write now, and the alerts it carries. */
  readonly write: { readonly line: QueueLine; readonly alert_ids: readonly string[] } | null
}

export function planPushes(input: {
  readonly open: readonly OpenPush[]
  readonly reader: ReaderState
  /** The queue file's lines, of every login: the limit is the terminal's, and MetaTrader counts no login. */
  readonly queue: readonly QueueLine[]
  readonly nowUnix: number
  readonly login: number
  readonly currency: string
  readonly lineId: string
}): PushPlan {
  const { open, reader, nowUnix } = input
  const expiredLines = [...new Set(open.flatMap((push) =>
    push.state === 'queued' && push.line_id !== null && nowUnix > push.updated_unix + LINE_TTL_SECONDS + ACK_GRACE_SECONDS ? [push.line_id] : []))]

  const pending = open.filter((push) => push.state === 'pending')
  const tooOld = (push: OpenPush): boolean => nowUnix - push.fired_unix > LINE_TTL_SECONDS
  const unsent = pending.flatMap((push): PushPlan['unsent'] => {
    if (reader === 'never') return [{ alert_id: push.alert_id, error_code: PUSH_UNSENT.noReader }]
    if (tooOld(push)) return [{ alert_id: push.alert_id, error_code: reader === 'silent' ? PUSH_UNSENT.readerSilent : PUSH_UNSENT.expired }]
    return []
  })

  const waiting = reader === 'answering' ? pending.filter((push) => !tooOld(push)) : []
  const writtenThisMinute = input.queue.filter((line) => line.not_after_unix - LINE_TTL_SECONDS > nowUnix - 60).length
  if (waiting.length === 0 || writtenThisMinute >= LINES_PER_MINUTE) return { expiredLines, unsent, write: null }

  const { level, text } = coalesce(waiting.map((push) => push.alert), input.currency)
  return {
    expiredLines,
    unsent,
    write: {
      line: { line_id: input.lineId, login: input.login, level, not_after_unix: nowUnix + LINE_TTL_SECONDS, text },
      alert_ids: waiting.map((push) => push.alert_id),
    },
  }
}
