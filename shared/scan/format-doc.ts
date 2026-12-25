import { BARS_CSV_HEADER } from './bars-csv.ts'
import { STATE_FIELDS } from './format-fields.ts'
import { SCAN_FORMAT, SCAN_SCHEMA_VERSION, SCAN_STATUSES } from './schema.ts'

/**
 * **`FORMAT.md` — the format, written into the folder for any reader** (SCAN-1, D-1193; the plan's §4.5). In the folder
 * because a program pointed at it cannot read the journal's code. One English text: what each file is, every field with its
 * unit and its clock, the closed-bar rule, the statuses, and that a file's age is the reader's to judge. It names no reader,
 * no product but this journal, no play and no threshold. The writer puts it in the folder whenever it is missing or its
 * bytes differ from this text — compared as bytes, never parsed. LF line ends, a trailing newline.
 */
const [LIVE, NOT_CONNECTED, ENDED] = SCAN_STATUSES

const INTRO = [
  `# The journal's market snapshot — format, schema ${String(SCAN_SCHEMA_VERSION)}`,
  '',
  'This folder holds, for each account the snapshot is switched on for, two files per MetaTrader login and symbol, rewritten',
  'about once a minute while the journal runs and MetaTrader is on that login:',
  '',
  '- `state_<login>_<SYMBOL>.json` — the market and the account’s day: UTF-8 JSON, two-space indented, LF line ends.',
  '- `bars_<login>_<SYMBOL>.csv` — the closed M1 bars of the previous market day and today.',
  '',
  'Nothing here is an instruction. A file is only ever replaced whole; none is ever deleted.',
  '',
  '`written_at` is when the file was written; the file cannot tell you whether the journal is still running, so judge its age',
  'with your own clock.',
  'A file the journal no longer writes — in a folder it has stopped writing to, or after it closed — keeps the status it was',
  'last written with: judge every file by its own `written_at`, never by its status alone.',
  '',
  '## Which symbols',
  '',
  'Each symbol of the broker day has its own two files: the day’s main symbol, and every other symbol the account defines',
  'that has an open plan, a live order of the journal’s or an open position, or that the day’s proposal, levels, calls,',
  'trades, plans or analyses name. An order placed in MetaTrader by hand does not make a file by itself. A symbol that has a',
  `file keeps it until that broker day ends, while the snapshot stays on and MetaTrader on the login; at the next day’s first write, a file whose symbol is not one of the new day’s is`,
  `marked ${ENDED}. The files of one login are written one after another, so their \`written_at\` can differ by seconds.`,
  '',
  '`symbol`, `quote`, `forming_bar`, `bars`, `levels`, `signals` and `day_calls` are the file’s own symbol’s. `account`, `risk`,',
  '`day`, `plans`, `positions`, `trades_today` and `news` are the whole account’s, the same in every file of the login (but for',
  'the seconds between their writes): count them once.',
  '',
  '## Units',
  '',
  '- **price** — a decimal string at the symbol’s digits, `3681.42`.',
  '- **money** — a decimal string with two decimals, in `account.currency`, `-32.40`.',
  '- **lots**, **percent**, **R multiple** — decimal strings with two decimals.',
  '- **instant** — ISO-8601 with this computer’s offset and no fraction, `2026-12-09T13:42:05+03:30`.',
  '- **broker time** — the broker’s wall clock, `YYYY-MM-DD HH:MM:SS`, with no zone. `clock` says how it relates to UTC.',
  '',
  '## Statuses',
  '',
  `- **${LIVE}** — MetaTrader is on this login and the journal judged it moments ago: every part is filled. A part that could`,
  '  not be read this minute is null, or its `state` says UNREAD, and its `read_at` is old.',
  `- **${NOT_CONNECTED}** — the journal still writes its own parts; ${'`account`, `risk`, `positions`, `quote`'} and`,
  '  `forming_bar` are null, and bars.csv is left as it was.',
  `- **${ENDED}** — MetaTrader moved to another login, or the account was archived, deleted or switched off, or the file’s`,
  '  broker day is over and its symbol is not one of the new day’s (`DAY_OVER`; it is written again if it becomes one): the header',
  '  alone (`format`, `schema`, `mode`, `status`, `status_reason`, `written_at`, `written_at_broker`, `account.login`,',
  '  `symbol.name`); every other part is null. The file is never deleted. After the snapshot is switched off, this folder',
  '  still names the login (in the files’ names and their headers) and keeps the market’s bars; no figure of the account stays.',
  '',
]

const BARS = [
  '## bars_<login>_<SYMBOL>.csv',
  '',
  `The header \`${BARS_CSV_HEADER}\`; one row per closed minute, oldest first; \`time\` is the broker time of the bar’s opening`,
  'minute; prices at the symbol’s digits; LF line ends, a trailing newline, no BOM. From 00:00 of the previous market day',
  '(Monday’s is Friday) to the last closed minute. **Closed** means a later read showed the minute ended: the last bar of any',
  'read is never in this file — the minute now forming is `forming_bar` in the state file. bars.csv is rewritten before the',
  'state file, and the state file’s `bars` names what it holds.',
  '',
]

/** The whole document. */
export function formatDoc(): string {
  const fields = STATE_FIELDS.map(([path, says]) => `- \`${path}\` — ${says}`)
  const state = ['## state_<login>_<SYMBOL>.json', '', `\`format\` is \`"${SCAN_FORMAT}"\`. Every field, in the order written:`, '', ...fields, '']
  return [...INTRO, ...state, ...BARS].join('\n')
}
