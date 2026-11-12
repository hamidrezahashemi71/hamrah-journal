import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { refsIn } from '../../../shared/card-ref/ref.ts'
import { refToCopy } from './RefMenuItem.tsx'
import en from './locale/en.ts'
import fa from './locale/fa.ts'

/**
 * **A card's reference id in its «…»** (NOTE-1B, D-975) — the press's logic as a pure helper and the words as static
 * markup (no DOM layer, D-034).
 */
describe('the reference id in a card’s «…»', () => {
  it('one press copies #N-7K3QM — exactly what «گفت‌وگو» resolves', () => {
    expect(refToCopy('N-7K3QM')).toBe('#N-7K3QM')
    expect(refsIn(`ببین ${refToCopy('N-7K3QM')}`)).toEqual(['N-7K3QM'])
  })

  it('shows the id isolated left to right inside the sentence, in both languages', () => {
    for (const words of [en, fa]) {
      expect(renderToStaticMarkup(words.copy('N-7K3QM') as ReactElement)).toContain('<bdi dir="ltr">N-7K3QM</bdi>')
      expect(renderToStaticMarkup(words.copied('N-7K3QM') as ReactElement)).toContain('<bdi dir="ltr">#N-7K3QM</bdi>')
    }
    expect(renderToStaticMarkup(fa.copy('N-7K3QM') as ReactElement)).toContain('کپی شناسه')
  })
})
