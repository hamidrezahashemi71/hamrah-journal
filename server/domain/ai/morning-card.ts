import { parseMorningBlock, ZONE_SOURCE_FA, type MorningBlock, type MorningZone } from '../../../shared/ai/morning.ts'
import { decimalProblem, parsePriceToScaled } from '../../../shared/price.ts'
import type { MorningPack } from './morning-pack.ts'

/**
 * **A morning answer, judged before it can become a card** (AI-1B, D-806). Pure.
 *
 * The owner's rule: **every price in the card exists in the bar pack, within one tick** — one scaled unit, the
 * instrument's smallest step. Checked: each zone's level, low and high, and every figure in the narrative that reads
 * as a price — a number with a decimal point or with four digits or more (scope-warden's rule, no heuristic band).
 * Dates and clock times are taken out first; Persian and Arabic digits are read as Latin, so a figure cannot slip past
 * in another script. Anything else refuses the whole card, naming the first figure that is not in the pack.
 */
export type MorningVerdict =
  | { readonly ok: true; readonly block: MorningBlock; readonly body: string }
  | { readonly ok: false; readonly reason: 'NO_BLOCK' } // no `morning` block, or one of another shape
  | { readonly ok: false; readonly reason: 'ZONES' } // a source twice, a source the pack has no candidate for, a level outside its band
  | { readonly ok: false; readonly reason: 'INVENTED'; readonly figure: string }

const LOCAL_DIGITS = /[۰-۹٠-٩٫]/g
const latinDigits = (text: string): string =>
  text.replace(LOCAL_DIGITS, (digit) => (digit === '٫' ? '.' : String((digit.charCodeAt(0) - (digit >= '٠' && digit <= '٩' ? 0x0660 : 0x06f0)))))

/** A figure's scaled value, or null when it does not read at the instrument's scale (more decimals than it has). */
function scaledOf(figure: string, priceScale: number): number | null {
  return decimalProblem(figure, priceScale) === null ? parsePriceToScaled(figure, priceScale) : null
}

function inPack(scaled: number | null, pack: MorningPack): boolean {
  return scaled !== null && (pack.prices.has(scaled) || pack.prices.has(scaled - 1) || pack.prices.has(scaled + 1))
}

/**
 * The narrative's figures that read as prices, in order. Dates, clock times, percentages and ×N counts are taken out
 * first. A grouping or decimal comma between digits (`,` `٬` `،`) is dropped, so «2,400» is read as 2400 and «150,25»
 * as 15025 — checked, and refused if not in the pack, never skipped as two small numbers (reviewer's M4).
 */
export function priceFiguresOf(narrative: string): string[] {
  const plain = latinDigits(narrative)
    .replace(/(\d)[,٬،](?=\d)/g, '$1')
    .replace(/\d{4}-\d{2}-\d{2}/g, ' ')
    .replace(/\b\d{1,2}:\d{2}\b/g, ' ')
    .replace(/\d+(?:\.\d+)?\s*[%٪]/g, ' ')
    // ×N, or a lone x before the digits — never the x that ends a word («max 2400.50» is still checked).
    .replace(/×\s*\d+(?:\.\d+)?|(?<![A-Za-z0-9])x\d+(?:\.\d+)?/gi, ' ')
  return (plain.match(/\d+(?:\.\d+)?/g) ?? []).filter((figure) => figure.includes('.') || figure.length >= 4)
}

const nearTo = (scaled: number | null, target: number): boolean => scaled !== null && Math.abs(scaled - target) <= 1

/**
 * Each zone is the candidate its source names, figure for figure within one tick — a price that is in the pack but
 * belongs to another bar must not go out labelled «سقف دیروز» (`data-integrity-reviewer`, AI-1B S1). Each source once.
 */
function zonesHold(zones: readonly MorningZone[], pack: MorningPack): boolean {
  if (new Set(zones.map((zone) => zone.source)).size !== zones.length) return false
  return zones.every((zone) => {
    const candidate = pack.candidates.find((offered) => offered.source === zone.source)
    if (candidate === undefined) return false
    const [level, low, high] = [zone.level, zone.low, zone.high].map((figure) => scaledOf(figure, pack.priceScale))
    return nearTo(level ?? null, candidate.level) && nearTo(low ?? null, candidate.low) && nearTo(high ?? null, candidate.high)
  })
}

export function judgeMorningAnswer(answer: string, pack: MorningPack): MorningVerdict {
  const block = parseMorningBlock(latinDigits(answer))
  if (block === null) return { ok: false, reason: 'NO_BLOCK' }
  for (const zone of block.zones) {
    for (const figure of [zone.level, zone.low, zone.high]) {
      if (!inPack(scaledOf(figure, pack.priceScale), pack)) return { ok: false, reason: 'INVENTED', figure }
    }
  }
  if (!zonesHold(block.zones, pack)) return { ok: false, reason: 'ZONES' }
  for (const figure of priceFiguresOf(block.narrative)) {
    if (!inPack(scaledOf(figure, pack.priceScale), pack)) return { ok: false, reason: 'INVENTED', figure }
  }
  return { ok: true, block, body: morningCardBody(block, pack) }
}

/**
 * The #analysis card's text, written by code from the judged block: the narrative, one line per zone with its source
 * named, the context proposal's slot — SIG-A is not built, so «—» — and his rule that at most two are confirmed.
 * Farsi, figures Latin (UX rule 5); the prices are the block's own strings, already checked against the pack.
 */
export function morningCardBody(block: MorningBlock, pack: MorningPack): string {
  const times = new Map(pack.candidates.map((candidate) => [candidate.source, candidate.n]))
  const zoneLine = (zone: MorningZone, index: number): string => {
    const n = times.get(zone.source) ?? null
    return `${String(index + 1)}. ${ZONE_SOURCE_FA[zone.source]}${n === null ? '' : ` ×${String(n)}`}: ${zone.level} (${zone.low}–${zone.high})`
  }
  return [
    block.narrative,
    '',
    `نواحی امروز — ${pack.symbol}:`,
    ...block.zones.map(zoneLine),
    '',
    'پیشنهاد کانتکست: —',
    'حداکثر دو ناحیه را تأیید کنید.',
  ].join('\n')
}
