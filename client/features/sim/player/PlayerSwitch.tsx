import { useState, type ReactNode } from 'react'

import { formatMinor } from '../../../../shared/money.ts'
import { sentence } from '../../../app/locale/isolate.ts'
import type { PlayerView } from '../../../../shared/sim/player/api.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { Button } from '../../../design/index.ts'
import { switchPlayer, SwitchRefused, usePlayer } from './api.ts'
import { PLAYER_WORDS } from './locale/index.ts'
import styles from './Player.module.css'

/**
 * **The mechanical player's switch, and its day as one quiet line** (SIM-4, the brief's item 5) — in the simulator's
 * transport bar, for the account on screen and the day being played. No banner, no alert, no toast (scope-warden: the
 * switch's own state says what the press did; alerts are off in the simulator, SPEC.md §2). On the twin's own page only
 * the line: the switch is his account's.
 *
 * The line is the twin's trades of the day priced as his are (`tradeOutcome`): «مکانیکی: +140.00 USD · +1.40R · 3
 * معامله» — money first, R after (R5); an R that cannot be said is left out, never a zero.
 */
type Words = (typeof PLAYER_WORDS)['en']

const signed = (minor: number): string => `${minor > 0 ? '+' : ''}${formatMinor(minor)}`

export function dayLine(view: PlayerView, words: Words): ReactNode {
  const { day } = view
  if (day === null) return null
  if (day.trades === 0) return words.noTrade
  const line = words.line(signed(day.net_minor), view.currency, day.r_hundredths === null ? null : signed(day.r_hundredths), day.trades)
  return day.closed < day.trades ? sentence(line, ` (${words.open(day.trades - day.closed)})`) : line
}

export function PlayerSwitch({ accountId, day }: { readonly accountId: string; readonly day: string }) {
  const words = useWords(PLAYER_WORDS)
  const player = usePlayer(accountId, day)
  const [busy, setBusy] = useState(false)
  /** What the last press could not do: an orphaned twin holding the player's login, or anything else. */
  const [failed, setFailed] = useState<'held' | 'failed' | null>(null)
  const view = player.data
  if (view === null) return null

  const flip = (): void => {
    setBusy(true)
    switchPlayer(accountId, day, !view.on)
      .then(() => { setFailed(null); player.reload() }, (cause: unknown) => { setFailed(cause instanceof SwitchRefused && cause.reason === 'login-held' ? 'held' : 'failed') })
      .finally(() => { setBusy(false) })
  }
  const line = dayLine(view, words)
  return (
    <span className={styles.player} data-sim-player={view.on ? 'on' : 'off'}>
      {view.self === 'OWNER' ? (
        <Button size="sm" variant="ghost" aria-pressed={view.on} disabled={busy} data-sim-player-switch onClick={flip}>{words.switch}</Button>
      ) : null}
      {view.on && view.no_risk_pct ? <span className={styles.note}>{words.noRiskPct}</span> : null}
      {line === null ? null : <span className={styles.line} data-sim-player-day dir="auto">{line}</span>}
      {failed === null ? null : <span className={styles.failed} role="alert">{failed === 'held' ? words.held : words.failed}</span>}
    </span>
  )
}
