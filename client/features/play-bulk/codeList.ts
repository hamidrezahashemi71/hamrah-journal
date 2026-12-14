import { createElement, type ReactElement } from 'react'

import { ltr } from '../../app/locale/isolate.ts'

/** Card codes as one list, left to right, each code its own `<bdi>`: a line may break between two codes and never inside one. */
export function codeList(refs: readonly string[]): ReactElement {
  return createElement('span', { dir: 'ltr' }, ...refs.flatMap((ref, index) => (index === 0 ? [ltr(ref)] : [', ', ltr(ref)])))
}
