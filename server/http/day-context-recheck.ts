import { brokerDayOfUnix, brokerDayStart, brokerNowUnix } from '../../shared/broker-day.ts'
import { clockBasis } from '../../shared/clock-history.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { RecheckAnswer } from '../../shared/schemas/day-context.ts'
import { M1_SECONDS, M5_SECONDS } from '../../shared/sp2l/bars.ts'
import { contextReadWindow, recheckOfM1 } from '../../shared/sp2l/context-proposal.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { listOffsetsFor } from '../repository/broker-clock-offsets.ts'
import { getContextProposal } from '../repository/context-proposals.ts'
import { getInstrument } from '../repository/instruments.ts'
import type { Watched } from '../signals/pass.ts'
import { readWindow } from '../signals/read.ts'
import type { OhlcBarsSource } from '../terminal/bars-source.ts'
import { headerCallVerdict } from './account-broker-day.ts'

/**
 * **«بررسی دوبارهٔ ساختار» — the last 102 closed M5 bars, measured on his press** (UX-10B item 8, D-1019). A measurement,
 * never a switch: this stores nothing and changes nothing, and the 09:30 proposal and his 09:30 call stay the day's
 * reference. Answered only for the current broker day of the account the guard watches, on a day that has its 09:30
 * proposal, on **that proposal's symbol** — so never before 09:30, never another login's bars — and never in the
 * simulator, whatever a restored journal holds. Why it cannot answer is said as a reason, never as a label.
 */
export interface RecheckDeps {
  readonly db: Db
  readonly bars: OhlcBarsSource
  readonly sim: boolean
  /** The account the guard watches and the login MetaTrader is on — null when it watches none. */
  readonly watched: () => Watched | null
}

export interface Measured {
  readonly answer: RecheckAnswer
  /** The login the bars were read under: an adoption is refused if MetaTrader moved off it during the read. */
  readonly login: number | null
}

const refused = (reason: Extract<RecheckAnswer, { ok: false }>['reason']): Measured => ({ answer: { ok: false, reason }, login: null })

/** A broker-clock instant's HH:MM, from its own seconds of the day: the broker's wall clock, never converted. */
function brokerClock(brokerUnix: number): string {
  const minutes = Math.floor((((brokerUnix % 86_400) + 86_400) % 86_400) / 60)
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

export async function measureRecheck(deps: RecheckDeps | undefined, account: Account, day: string, now: () => Date): Promise<Measured> {
  if (deps === undefined) return refused('NOT_WATCHED')
  if (deps.sim) return refused('SIM')
  const watched = deps.watched()
  if (watched === null || watched.accountId !== account.id) return refused('NOT_WATCHED')
  const instant = now()
  const verdict = headerCallVerdict(deps.db, account, day, instant)
  if (verdict !== 'OK') return refused(verdict)
  const proposal = getContextProposal(deps.db, account.id, day)
  if (proposal === null) return refused('NO_PROPOSAL')
  const instrument = getInstrument(deps.db, account.id, proposal.symbol)
  if (instrument === null) return refused('NO_SYMBOL')
  const offset = clockBasis(listOffsetsFor(deps.db, account.id, watched.login), null)?.storedFrom?.offset_minutes
  if (offset === undefined) return refused('NO_CLOCK')
  const brokerNow = brokerNowUnix(instant, offset)
  const dayStart = brokerDayStart(brokerNow)
  if (brokerDayOfUnix(dayStart) !== day) return refused('NOT_TODAY')

  // From the morning window's own start, through the minute now forming: the forming bar's bucket is never used.
  const read = await readWindow(deps.bars, proposal.symbol, instrument.price_scale, contextReadWindow(dayStart).from, brokerNow - (brokerNow % M1_SECONDS))
  if (!read.ok) return refused(read.reading === 'OLD_CONNECTOR' ? 'OLD_CONNECTOR' : 'NO_BARS')
  const { proposal: measured, lastBarTime } = recheckOfM1(read.bars)
  return {
    login: watched.login,
    answer: {
      ok: true,
      symbol: proposal.symbol,
      label: measured.state === 'proposed' ? measured.label : null,
      ratio_bp: measured.state === 'proposed' ? measured.ratio_bp : null,
      move_atr_hundredths: measured.state === 'proposed' ? measured.move_atr_hundredths : null,
      m5_bars: measured.m5_bars,
      through: lastBarTime === null ? null : brokerClock(lastBarTime + M5_SECONDS),
      measured_at: nowIsoWithOffset(now()),
    },
  }
}

/** Whether the guard still watches this account, on the login the bars were read under. */
export function stillWatched(deps: RecheckDeps | undefined, accountId: string, login: number | null): boolean {
  const watched = deps?.watched() ?? null
  return watched !== null && watched.accountId === accountId && watched.login === login
}
