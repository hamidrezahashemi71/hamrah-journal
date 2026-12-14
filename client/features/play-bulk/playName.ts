import { createElement, type ReactElement } from 'react'

import type { Setup } from '../../../shared/schemas/setup.ts'
import { getSetup, playTitle } from '../../../shared/setups/index.ts'

/** A play as he reads it anywhere, in its own direction inside a sentence; its id, should the list not have arrived. */
export function playNode(setups: readonly Setup[], id: string): ReactElement {
  const setup = getSetup(setups, id)
  return createElement('bdi', { dir: 'auto' }, setup === null ? id : playTitle(setup))
}
