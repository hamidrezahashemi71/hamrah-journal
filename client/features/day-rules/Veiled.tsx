import type { ReactNode } from 'react'

import { VEIL } from './veil.ts'

/**
 * **A figure behind the balance's veil** (G8, D-667): «••••» while veiled — the figure itself is not rendered at all,
 * so neither the page's text nor an attribute carries it — and the figure when not.
 */
export function Veiled({ veiled, children }: { veiled: boolean; children: ReactNode }) {
  return veiled ? <span data-veiled>{VEIL}</span> : <>{children}</>
}
