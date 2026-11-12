import { oneRFrom } from '../../../shared/plan-build/formulas.ts'
import { formatScaled } from '../../../shared/price.ts'
import { stopOnLosingSide, twoRTargetOf } from '../../../shared/schemas/plan-marks.ts'
import type { Direction } from '../../../shared/schemas/primitives.ts'

/**
 * **The plan form's 1R target, as pure steps** (UX-8 A3, the owner's ruling of 2026-11-10 15:49 — AUTO-FILL; D-978,
 * superseding D-835 for the form only). Once entry, side and stop are there with the stop on the losing side, the
 * target box holds `2·entry − stop` and follows every change of them **until he types in it** — then it is his and
 * stops following. A box he emptied takes the 1R price again only when entry, stop or side next move, so clearing it
 * to retype is never refilled under his cursor. No React here: `useOneRTarget` applies the step; this file is tested.
 */
export interface OneRState {
  /** The box holds the journal's 1R price, and moves with entry and stop. */
  readonly follows: boolean
  /** What the journal last put in the box — a box holding anything else was typed. */
  readonly lastAuto: string
  /** The 1R text at the last step — a change of it is entry, stop or side moving. */
  readonly prevAuto: string
}

/** The 1R price as the box would show it, at the instrument's decimals (P1); '' when there is none to show. */
export function oneRTextOf(direction: Direction | null, entryScaled: number | null, stopScaled: number | null, scale: number | null): string {
  if (scale === null || entryScaled === null || stopScaled === null || !stopOnLosingSide(direction, entryScaled, stopScaled)) return ''
  const target = oneRFrom(entryScaled, stopScaled)
  return target > 0 ? formatScaled(target, scale) : ''
}

/** The 2R price for the small line under the box; '' when there is none. */
export function twoRTextOf(direction: Direction | null, entryScaled: number | null, stopScaled: number | null, scale: number | null): string {
  if (scale === null || entryScaled === null || stopScaled === null || !stopOnLosingSide(direction, entryScaled, stopScaled)) return ''
  const target = twoRTargetOf(entryScaled, stopScaled)
  return target > 0 ? formatScaled(target, scale) : ''
}

/**
 * **How the form opens**: following when the card's target was the journal's 1R price, or when the box opens empty on
 * a new plan, or on a saved one whose entry or stop is still missing — a prep plan whose figures come after its trigger.
 * A saved plan he left with entry and stop but no target keeps its empty box: opening it must not write a target he
 * never saw (data-integrity-reviewer, UX-8 m4). A target a derivation or he gave stays his.
 */
export function openingOneR(targetRule: string | null, targetText: string, autoText: string, saved = false): OneRState {
  const follows = targetRule === 'AUTO_1R' || (targetText.trim() === '' && (!saved || autoText === ''))
  return { follows, lastAuto: follows ? targetText : '', prevAuto: autoText }
}

/** One step against what the boxes say now: the next state, and the text to put in the target box (or null). */
export function stepOneR(state: OneRState, now: { readonly target: string; readonly autoText: string }): OneRState & { readonly set: string | null } {
  const moved = state.prevAuto !== now.autoText
  if (state.follows) {
    if (now.target !== state.lastAuto) return { follows: false, lastAuto: state.lastAuto, prevAuto: now.autoText, set: null } // he typed
    if (now.autoText !== now.target) return { follows: true, lastAuto: now.autoText, prevAuto: now.autoText, set: now.autoText }
    return { ...state, prevAuto: now.autoText, set: null }
  }
  if (moved && now.target.trim() === '' && now.autoText !== '') return { follows: true, lastAuto: now.autoText, prevAuto: now.autoText, set: now.autoText }
  return { ...state, prevAuto: now.autoText, set: null }
}
