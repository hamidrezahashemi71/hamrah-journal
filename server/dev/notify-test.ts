import crypto from 'node:crypto'

import { formatQueueLine, LINE_TTL_SECONDS } from '../../shared/live-guard/notify/queue-line.ts'
import { createNotifyFiles, notifyFolder } from '../live/notify-files.ts'

/**
 * **`pnpm notify:test <login> [count] [level]` — the owner's own check of the phone push** (5L-A-2: V3b and V6).
 *
 * It appends `count` test lines for `login` to `notify-queue.csv` in MetaTrader's Common folder, exactly as the
 * journal would, and nothing else: it starts nothing, stops nothing, and touches neither the journal's database nor
 * its server. The recorder EA sends them one per timer pass and acknowledges each in `notify-sent-<login>.csv`.
 *
 * The lines belong to no alert, so the journal ignores their acknowledgements. Run by him, never by a session.
 */
function main(args: readonly string[]): number {
  const [loginText, countText = '1', levelText = '2'] = args
  const login = Number(loginText)
  const count = Number(countText)
  if (!Number.isSafeInteger(login) || login <= 0 || !Number.isSafeInteger(count) || count < 1 || count > 20 || (levelText !== '2' && levelText !== '3')) {
    console.error('usage: pnpm notify:test <MetaTrader login> [count 1-20, default 1] [level 2 or 3, default 2]')
    return 2
  }
  const folder = notifyFolder(process.env)
  const files = createNotifyFiles(folder)
  const now = Math.floor(Date.now() / 1000)
  for (let number = 1; number <= count; number += 1) {
    files.appendQueue(formatQueueLine({
      line_id: crypto.randomUUID(), login, level: levelText === '3' ? 3 : 2, not_after_unix: now + LINE_TTL_SECONDS,
      text: `Hamrah test ${String(number)} of ${String(count)} - level ${levelText}`,
    }))
  }
  console.log(`${String(count)} test line(s) for login ${String(login)} appended to ${folder ?? '?'}\\notify-queue.csv`)
  console.log(`Each is good for ${String(LINE_TTL_SECONDS / 60)} minutes. The recorder sends one every 5 s; its answers are in notify-sent-${String(login)}.csv.`)
  return 0
}

try {
  process.exitCode = main(process.argv.slice(2))
} catch (cause: unknown) {
  console.error(cause instanceof Error ? cause.message : cause)
  process.exitCode = 1
}
