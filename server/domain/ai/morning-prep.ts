import { formatScaled } from '../../../shared/price.ts'
import type { MorningPack } from './morning-pack.ts'

/**
 * **The prep indicator's levels in the morning pack** (PREP-1, the owner's ruling R3, D-943). Pure. AI-1B's narrative is
 * stage 3 of his routine, after the machine's stage 1, and may READ the prep: the levels are printed after the bars, as
 * facts to cite — never as zones (a zone is still the pack's own candidate, `zonesHold`) — and their prices join the
 * set the answer's figures are judged against, so a figure Claude cites from the prep is not called invented. It writes
 * no level of its own.
 */
export interface PrepPackLevel {
  readonly name: string
  readonly price_scaled: number
  readonly touches_48h: number | null
}

export function withPrep(pack: MorningPack, levels: readonly PrepPackLevel[]): MorningPack {
  if (levels.length === 0) return pack
  const prices = new Set(pack.prices)
  for (const level of levels) prices.add(level.price_scaled)
  return { ...pack, prices, prep: levels }
}

export function prepPackLines(pack: MorningPack): string[] {
  const prep = pack.prep ?? []
  if (prep.length === 0) return []
  return [
    '',
    "## The prep indicator's 09:30 levels — facts to cite, not zones",
    ...prep.map((level) => `${level.name} ${formatScaled(level.price_scaled, pack.priceScale)}${level.touches_48h === null ? '' : ` x${String(level.touches_48h)}`}`),
  ]
}
