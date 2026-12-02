import type { RefObject } from 'react'

import type { CardKindId } from '../../../shared/card-kinds/types.ts'
import { useShutKinds } from '../day-pause/index.ts'

/**
 * **One way a kind is picked — the bar's press and the digit after `N`** (PAUSE-1 §2.3, D-1124). A kind open now opens its form;
 * a kind a pause shuts opens nothing and writes nothing: the focus goes to its shut button in the picker, whose tooltip says why
 * as it takes the focus. The registry's variant decides which kinds (`useShutKinds`), never a kind named here.
 */
export function usePickKind(accountId: string, open: (kind: CardKindId) => void, picker: RefObject<HTMLDivElement | null>): (kind: CardKindId) => void {
  const shut = useShutKinds(accountId)
  return (kind) => {
    if (!shut.has(kind)) {
      open(kind)
      return
    }
    picker.current?.querySelector<HTMLElement>(`[data-new-card="${kind}"]`)?.focus()
  }
}
