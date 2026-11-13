import { NO_SETUP_ID, type Setup } from '../../../shared/schemas/setup.ts'
import { pickableSetups, setupTitle } from '../../../shared/setups/index.ts'

/**
 * **The plays a press can choose** (PLAY-1A, D-992) — pure. A play is a setup's name (his Q2), each version he still
 * trades a chip of its own, in the Settings list's order (by name, then oldest version first); the version a card
 * already names stays a chip even if he has retired it since, so opening an old card never drops it; and «بدون پلی» —
 * the built-in "no setup", a decision and not a blank — always last.
 */
export interface PlayChoice {
  readonly value: string
  /** `PLAY-1 v1` — his spelling, the same in both languages; null for «بدون پلی», whose words are the page's. */
  readonly title: string | null
}

export function playChoices(setups: readonly Setup[], current: string | null): PlayChoice[] {
  const named = pickableSetups(setups, current).filter((setup) => setup.id !== NO_SETUP_ID)
  return [...named.map((setup) => ({ value: setup.id, title: setupTitle(setup) ?? setup.id })), { value: NO_SETUP_ID, title: null }]
}
