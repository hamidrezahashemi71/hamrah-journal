import type { SimDayChoice, SimEngineStatus } from '../../../shared/sim/engine.ts'
import type { SimLayout } from '../launch-config.ts'
import { randomOtherDay, type BarDays, type DayLister } from './days.ts'
import { writePacks, type PacksAnswer } from './packs-file.ts'
import { currentSimConfig, writeSimDay } from './settings.ts'

/**
 * **The day picker's side of the supervisor** (SIM-3 item 3, D-754, D-755): the bar file's days, another day to play,
 * his packs saved. Every write is behind the supervisor's refusals — the same ones as a start and a settings save — so a
 * test journal can never write into his simulator folder (data-integrity-reviewer, SIM-3b).
 *
 * - **A day change is a restart, not a seek**: the clock cannot go back once traded (D-745), and a restart is a fresh
 *   book (D-746). It starts an engine that was off too — he picked the day to play it.
 * - **One at a time**: a second press while the first restarts would interleave two stops and two starts.
 */
export interface DayControlDeps {
  readonly layout: SimLayout
  /** The supervisor's refusals, judged again at each write. */
  readonly refusals: () => string[]
  readonly listDays: DayLister
  readonly running: () => boolean
  readonly stop: () => Promise<void>
  readonly start: () => Promise<SimEngineStatus>
}

export interface DayControl {
  days(): Promise<BarDays>
  playDay(choice: SimDayChoice): Promise<SimEngineStatus>
  savePacks(text: string): PacksAnswer
}

export function createDayControl({ layout, refusals, listDays, running, stop, start }: DayControlDeps): DayControl {
  const refuse = (): void => {
    const refused = refusals()
    if (refused.length > 0) throw new Error(refused.join('; '))
  }
  const days = (): Promise<BarDays> => {
    const config = currentSimConfig(layout)
    return listDays(config.bars, config.symbol.digits)
  }

  const changeDay = async (choice: SimDayChoice): Promise<SimEngineStatus> => {
    const listing = await days()
    if (listing.days === null) throw new Error(listing.error ?? 'the bar file could not be read')
    const random = 'random' in choice
    const day = random ? randomOtherDay(listing.days, currentSimConfig(layout).day) : choice.day
    if (day === null || !listing.days.includes(day)) throw new Error(`the bar file holds no bar on ${day ?? 'any day'}`)
    writeSimDay(layout, day, random)
    if (running()) await stop()
    return start()
  }

  let changing = false
  const playDay = async (choice: SimDayChoice): Promise<SimEngineStatus> => {
    refuse()
    if (changing) throw new Error('a day is already being started')
    changing = true
    try {
      return await changeDay(choice)
    } finally {
      changing = false
    }
  }

  const savePacks = (text: string): PacksAnswer => {
    const refused = refusals()
    return refused.length > 0 ? { ok: false, error: refused.join('; ') } : writePacks(layout.root, text)
  }

  return { days, playDay, savePacks }
}
