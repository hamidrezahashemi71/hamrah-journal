import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

/**
 * **The skeleton's motion obeys reduced motion** (UX-1 item 5, D-370). The shimmer only says "working"; with
 * `prefers-reduced-motion: reduce` the bars must stand still. Read from the stylesheet itself — the one place the rule
 * lives — so deleting the media block, or animating something other than `.bar`, fails here before any browser runs.
 */
const css = fs.readFileSync(path.join(import.meta.dirname, 'Skeleton.module.css'), 'utf8')

describe('Skeleton.module.css', () => {
  it('animates only the bars', () => {
    const animated = [...css.matchAll(/([^{}]+)\{[^{}]*\banimation:(?!\s*none)[^;]+;/g)].map((match) => match[1]?.trim())
    expect(animated).toEqual(['.bar'])
  })

  it('stops them under prefers-reduced-motion', () => {
    const block = /@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? ''
    expect(block).toMatch(/\.bar\s*\{\s*animation:\s*none;\s*\}/)
  })

  it('has a row shape for every variant the component offers', () => {
    const component = fs.readFileSync(path.join(import.meta.dirname, 'Skeleton.tsx'), 'utf8')
    const variants = /export type SkeletonVariant = ([^\n]+)/.exec(component)?.[1]?.match(/'[^']+'/g) ?? []
    expect(variants.length).toBe(2) // the fill panel's went with it (SYNC-1)
    for (const variant of variants) expect(css, variant).toContain(`.${variant.slice(1, -1)}`)
  })
})
