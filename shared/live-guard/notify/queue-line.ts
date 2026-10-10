/**
 * **The three files the journal and the recorder EA talk through** (5L-A-2, D-395), all in
 * `Terminal\Common\Files\HamrahJournal\`. Pure: text in, values out. ASCII, one record a line.
 *
 *   notify-queue.csv            the journal appends:   v1,<line_id>,<login>,<level>,<not_after_unix>,<text>,end
 *   notify-sent-<login>.csv     the EA appends:        v1,<line_id>,claim        — before it sends, then
 *                                                      v1,<line_id>,<pushed 1|0>,<error>,<alerted 1|0>
 *   notify-reader-<login>.csv   the EA rewrites:       v1,<gmt_unix>          — "I am reading the queue"
 *
 * - **The login is on the line** because the Common folder is shared by every terminal on the machine: a recorder
 *   sends only the lines of the login it is attached to, so two terminals never push one alert twice.
 * - **`not_after` is UTC seconds.** A line is never sent after it, so nothing stale goes out after a reconnect.
 * - **`text` holds no comma**, so a reader needs no quoting rule.
 * - **A queue line ends in the word `end`.** The EA reads with MQL5's line reader, which cannot tell a finished line
 *   from one still being written; a line whose seventh field is not `end` is not there yet, and is never sent cut short.
 * - **The claim is the EA's own memory, not the journal's**: it is what keeps a terminal that closed between a push
 *   and its acknowledgement from pushing the line again. `parseSent` reads the five-field lines only, so a line that
 *   was claimed and never acknowledged is, to the journal, a line that never went out — and expires as unsent.
 * - **A line with no end-of-line is not there yet** either — the journal's own reading of all three files, exactly as
 *   of the recorder's event files.
 */
export const QUEUE_FILE = 'notify-queue.csv'
export const QUEUE_HEADER = '#hamrah-notify v1'
export const sentFileOf = (login: number): string => `notify-sent-${String(login)}.csv`
export const readerFileOf = (login: number): string => `notify-reader-${String(login)}.csv`

/** MetaTrader's own limit on a push (`SendNotification`). */
export const PUSH_TEXT_MAX = 255
/** How long a line may wait for the EA. Past it the line is never sent, and its alerts are shown as unsent. */
export const LINE_TTL_SECONDS = 600

export interface QueueLine {
  readonly line_id: string
  readonly login: number
  readonly level: 2 | 3
  readonly not_after_unix: number
  readonly text: string
}

export interface Ack {
  readonly line_id: string
  readonly pushed: boolean
  /** MetaTrader's `GetLastError` when the push was refused; 0 otherwise. */
  readonly error: number
  /** The terminal's Alert was raised (level 3). */
  readonly alerted: boolean
}

const EOL = '\r\n'
const LINE_END = 'end'

/** Printable ASCII with no comma or quote, at most 255 characters: what both sides can carry without a quoting rule. */
export function pushSafe(text: string): string {
  return text.replaceAll(/[^\x20-\x7e]|[,"]/g, ' ').replaceAll(/ {2,}/g, ' ').trim().slice(0, PUSH_TEXT_MAX)
}

export function formatQueueLine(line: QueueLine): string {
  return `v1,${line.line_id},${String(line.login)},${String(line.level)},${String(line.not_after_unix)},${pushSafe(line.text)},${LINE_END}${EOL}`
}

/** The complete lines of a file: everything up to the last end-of-line, with the header and blank lines left out. */
function completeLines(text: string): string[] {
  const end = text.lastIndexOf('\n')
  if (end < 0) return []
  return text.slice(0, end).split('\n').map((line) => line.replace(/\r$/, '')).filter((line) => line.startsWith('v1,'))
}

const wholeNumber = (text: string | undefined): number | null => (text !== undefined && /^-?[0-9]{1,15}$/.test(text) ? Number(text) : null)
const flag = (text: string | undefined): boolean | null => (text === '1' ? true : text === '0' ? false : null)

/** A line of another shape is left out, never guessed at. */
export function parseQueue(text: string): QueueLine[] {
  return completeLines(text).flatMap((line) => {
    const [, line_id, login, level, notAfter, text, end, ...more] = line.split(',')
    const [loginNumber, levelNumber, not_after_unix] = [wholeNumber(login), wholeNumber(level), wholeNumber(notAfter)]
    if (line_id === undefined || line_id === '' || loginNumber === null || not_after_unix === null || text === undefined || end !== LINE_END || more.length > 0) return []
    if (levelNumber !== 2 && levelNumber !== 3) return []
    return [{ line_id, login: loginNumber, level: levelNumber, not_after_unix, text }]
  })
}

export function parseSent(text: string): Ack[] {
  return completeLines(text).flatMap((line) => {
    const fields = line.split(',')
    const [, line_id] = fields
    const [pushed, error, alerted] = [flag(fields[2]), wholeNumber(fields[3]), flag(fields[4])]
    if (fields.length !== 5 || line_id === undefined || line_id === '' || pushed === null || error === null || alerted === null) return []
    return [{ line_id, pushed, error, alerted }]
  })
}

/** When the recorder last said it was reading, in UTC seconds — null when the file says nothing readable. */
export function parseReader(text: string): number | null {
  const last = completeLines(text).at(-1)?.split(',')
  return last?.length === 2 ? wholeNumber(last[1]) : null
}
