import { MAIN_PLAY_NAME, NO_SETUP_ID, type Setup } from '../../../shared/schemas/setup.ts'
import { pickableSetups, setupTitle } from '../../../shared/setups/index.ts'

/**
 * **The plays a press can choose** (PLAY-1A, D-992) — pure. A play is a setup's name (his Q2), each version he still
 * trades a chip of its own, in the Settings list's order (by name, then oldest version first); the version a card
 * already names stays a chip even if he has retired it since, so opening an old card never drops it; and «Main» — the
 * built-in play, his main path (HOUG-1, D-1026) — always last.
 */
export interface PlayChoice {
  readonly value: string
  /** `PLAY-1 v1` — his spelling, the same in both languages; «Main» for the built-in. */
  readonly title: string
}

export function playChoices(setups: readonly Setup[], current: string | null): PlayChoice[] {
  const named = pickableSetups(setups, current).filter((setup) => setup.id !== NO_SETUP_ID)
  return [...named.map((setup) => ({ value: setup.id, title: setupTitle(setup) ?? setup.id })), { value: NO_SETUP_ID, title: MAIN_PLAY_NAME }]
}
