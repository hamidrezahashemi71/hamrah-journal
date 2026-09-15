import { createContext, useContext } from 'react'

/**
 * **The label of the kind a card form is writing, in the page's language** — for `CardFormFrame`'s
 * "Add Plan" button (D-163).
 *
 * A context rather than a prop, for D-148's reason: the frame is rendered by all five kinds' `Form`s,
 * none of which has any use for the label, and threading it through them would be five pass-throughs.
 * And not a read of the kinds registry from the frame itself: `kinds/index.ts` imports every `Form`,
 * every `Form` renders the frame, and the frame importing the registry back would be a cycle.
 *
 * `CardFormDialog` — which already reads the registry for the `Form` — provides it. **No provider is an
 * error**: a frame showing a blank or an English label under `fa` is the silent fallback spec §8 forbids.
 */
export const KindLabelContext = createContext<string | null>(null)

export function useKindLabel(): string {
  const label = useContext(KindLabelContext)
  if (label === null) {
    throw new Error('A card form was rendered outside CardFormDialog, which provides its kind label')
  }
  return label
}
