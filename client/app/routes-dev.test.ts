import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { ROOT, sourceFilesUnder } from '../../shared/source-files.ts'
import { sectionOf } from './sidebar/sectionOf.ts'
import { parseRoute, routeToHash } from './routes.ts'

/**
 * **The icon gallery is the development app's alone** (ICON-1, D-1049): `#/dev/icons` is a page only when the client
 * runs for development — his journal's build reads the same address as `unknown` — no sidebar item names it, and the
 * page is reached by one lazy import inside `App.tsx`'s `import.meta.env.DEV` branch, so the build leaves it out.
 */
describe('#/dev/icons (D-1049)', () => {
  it('is the gallery in the development app, and builds the same hash back', () => {
    expect(parseRoute('#/dev/icons', null, true)).toEqual({ name: 'dev-icons' })
    expect(routeToHash({ name: 'dev-icons' })).toBe('#/dev/icons')
  })

  it('is no page in his journal\'s build', () => {
    expect(parseRoute('#/dev/icons')).toEqual({ name: 'unknown' })
    expect(parseRoute('#/dev/icons', null, false)).toEqual({ name: 'unknown' })
  })

  it('is no other address under #/dev', () => {
    expect(parseRoute('#/dev', null, true)).toEqual({ name: 'unknown' })
    expect(parseRoute('#/dev/other', null, true)).toEqual({ name: 'unknown' })
    expect(parseRoute('#/dev/icons/x', null, true)).toEqual({ name: 'unknown' })
  })

  it('has no sidebar item', () => {
    expect(sectionOf({ name: 'dev-icons' })).toBeNull()
  })

  it('is imported once, lazily, under the development flag', () => {
    const importers = sourceFilesUnder('client')
      .filter((file) => !file.startsWith('client/dev/') && !/\.test\.tsx?$/.test(file))
      .filter((file) => /['"](\.\.\/)+dev\/|['"]\.\/dev\//.test(readFileSync(join(ROOT, file), 'utf8')))
    expect(importers).toEqual(['client/app/App.tsx'])
    const app = readFileSync(join(ROOT, 'client/app/App.tsx'), 'utf8')
    expect(app).toContain("const IconGallery = import.meta.env.DEV ? lazy(() => import('../dev/IconGallery.tsx')) : null")
    expect(app.match(/dev\/IconGallery/g)).toHaveLength(1)
  }, 60_000)
})
