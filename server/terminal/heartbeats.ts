import { readerState, type ReaderState } from '../../shared/live-guard/notify/plan-pushes.ts'
import { parseReader, readerFileOf } from '../../shared/live-guard/notify/queue-line.ts'
import type { NotifyFiles } from '../live/notify-files.ts'

/**
 * **The recorder EA's heartbeat, as the «متاتریدر» checklist shows it** (TERM-1 item 3): whether it answers, and when
 * it was last seen. Its file holds `v1,<gmt_unix>` and nothing else — the EA's version is written nowhere the journal
 * can read, so the row has none (owner's plan-mode ruling: no EA change). The same judgement `deliver.ts` makes, read
 * on the page's own request, never on a timer. A file that could not be read is said as unknown, never as silence.
 */
export interface RecorderBeat {
  readonly state: ReaderState | 'unknown'
  /** The heartbeat's own instant, seconds since the epoch; null when there is none to read. */
  readonly seen_unix: number | null
}

export function recorderBeat(files: Pick<NotifyFiles, 'read'>, login: number, nowUnix: number): RecorderBeat {
  try {
    const text = files.read(readerFileOf(login))
    return { state: readerState(text, nowUnix), seen_unix: text === null ? null : parseReader(text) }
  } catch {
    return { state: 'unknown', seen_unix: null }
  }
}
