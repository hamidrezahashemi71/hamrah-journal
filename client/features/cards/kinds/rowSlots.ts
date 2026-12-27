import type { ReactNode } from 'react'

/** **What stands around a kind's row** (SCAN-2, D-1271): who it is from, what its opening values do not say, and the presses beside its save. */
export interface RowSlots {
  readonly title: ReactNode
  readonly facts: ReactNode
  readonly presses: ReactNode
  /** Why no new plan is made now; null when one may be. */
  readonly shut: string | null
}
