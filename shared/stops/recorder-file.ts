/**
 * **One recorder event file, read** (day 23C, D-315, D-371).
 *
 * The connector hands the file over verbatim (`GET /recorder-events`). Which of its lines count is decided here and
 * nowhere else, because the live assistant will read the same format.
 *
 * ```
 * #hamrah-events v1
 * v1,<KIND>,<broker_time_msc>,<login>,<position>,<deal>,<symbol>,<sl>,<tp>
 * ```
 *
 * **A line that cannot be read is absent, never zero** (D-299's rule, `recorder/README.md`). A line is absent when:
 * - it has no end-of-line (the EA may be writing it);
 * - it has other than nine fields, or is not `v1`;
 * - it is of a kind this reader does not know (`DEAL`, `ACCOUNT`, `SHOT` and `NEWS` are reserved);
 * - any field fails its own shape.
 *
 * A file whose first line is not the header is absent whole. The stop and target stay the EA's decimal strings: their
 * scale is the instrument's, which `stop-evidence.ts` knows and this does not. `0.00` is MetaTrader's "none set".
 */

export const RECORDER_HEADER = '#hamrah-events v1'

export const RECORDER_TYPES = ['POSITION', 'EXIT', 'STARTUP'] as const
export type RecorderLineType = (typeof RECORDER_TYPES)[number]

export interface RecorderEvent {
  readonly type: RecorderLineType
  /** The broker's clock, in milliseconds. A `POSITION` line holds whole seconds (`TimeTradeServer`). */
  readonly broker_time_msc: number
  readonly account: number
  readonly position: number
  /** The closing deal on an `EXIT` line; 0 on the others. */
  readonly deal: number
  readonly symbol: string
  readonly sl: string
  readonly tp: string
}

const FIELDS = 9
const WHOLE = /^[0-9]+$/
const DECIMAL = /^[0-9]+(\.[0-9]+)?$/
const SYMBOL = /^[A-Za-z0-9._#-]+$/

export function recorderEvents(text: string): RecorderEvent[] {
  return readRecorderFile(text).events
}

/**
 * **The events, and how many lines were lost.** A lost line may be the very one that set a stop. If it is gone, the
 * next `POSITION` line would look like the first. So a file that lost any line is a **gap** for its broker day
 * (`data-integrity-reviewer`, 23C-1, D-372). A line lost this way is:
 * - torn, or merged with the next (D-314);
 * - of a format this reader cannot read;
 * - the unended last piece.
 * A well-formed `v1` line of a kind reserved for later is ignored, not lost.
 */
export function readRecorderFile(text: string): { readonly events: RecorderEvent[]; readonly dropped: number } {
  if (text === '') return { events: [], dropped: 0 }
  // Every piece but the last ended with a newline. The last did not: it is empty, or a line still being written.
  const pieces = text.split('\n')
  const unended = pieces.at(-1) === '' ? 0 : 1
  const ended = pieces.slice(0, -1).map((line) => line.replace(/\r$/, ''))
  const [header, ...lines] = ended
  if (header !== RECORDER_HEADER) return { events: [], dropped: Math.max(1, ended.length + unended) }
  let dropped = unended
  const events = lines.flatMap((line) => {
    const event = eventOf(line)
    if (event === null && !isReservedLine(line)) dropped += 1
    return event === null ? [] : [event]
  })
  return { events, dropped }
}

/** One account's files as the connector lists them (`GET /recorder-events`): every event, and the days with a gap. */
export interface RecorderFileEntry {
  readonly name: string
  readonly text?: string
  readonly unreadable?: boolean
}

export function recorderSources(files: readonly RecorderFileEntry[]): { readonly events: RecorderEvent[]; readonly gapDays: string[] } {
  const events: RecorderEvent[] = []
  const gapDays: string[] = []
  for (const file of files) {
    const match = /^events-[0-9]+-([0-9]{4})([0-9]{2})([0-9]{2})\.csv$/.exec(file.name)
    if (match === null) continue
    const day = `${match[1] as string}-${match[2] as string}-${match[3] as string}`
    const read = file.text === undefined || file.unreadable === true ? null : readRecorderFile(file.text)
    if (read === null || read.dropped > 0) gapDays.push(day)
    if (read !== null) events.push(...read.events)
  }
  return { events, gapDays }
}

/** A well-formed v1 line of a kind this reader does not use: `DEAL`, `ACCOUNT`, `SHOT`, `NEWS`, or one added later. */
function isReservedLine(line: string): boolean {
  const fields = line.split(',')
  return fields.length === FIELDS && fields[0] === 'v1' && /^[A-Z]+$/.test(fields[1] ?? '') && !isType(fields[1] ?? '')
}

function eventOf(line: string): RecorderEvent | null {
  const fields = line.split(',')
  if (fields.length !== FIELDS) return null
  const [version, type, msc, account, position, deal, symbol, sl, tp] = fields as [
    string, string, string, string, string, string, string, string, string,
  ]
  if (version !== 'v1' || !isType(type)) return null
  const numbers = [msc, account, position, deal].map(wholeOrNull)
  const [brokerTimeMsc, accountNumber, positionNumber, dealNumber] = numbers
  if (brokerTimeMsc == null || accountNumber == null || positionNumber == null || dealNumber == null) return null
  if (brokerTimeMsc === 0 || accountNumber === 0 || positionNumber === 0) return null
  if ((type === 'EXIT') !== (dealNumber !== 0)) return null // a closing deal on an EXIT line, and only there
  if (!SYMBOL.test(symbol) || !DECIMAL.test(sl) || !DECIMAL.test(tp)) return null
  return {
    type, broker_time_msc: brokerTimeMsc, account: accountNumber, position: positionNumber, deal: dealNumber, symbol, sl, tp,
  }
}

function isType(type: string): type is RecorderLineType {
  return (RECORDER_TYPES as readonly string[]).includes(type)
}

function wholeOrNull(field: string): number | null {
  if (!WHOLE.test(field)) return null
  const value = Number(field)
  return Number.isSafeInteger(value) ? value : null
}
