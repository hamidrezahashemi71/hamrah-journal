import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { paletteOf, readTokenSheet, resolveColour, withoutComments } from '../design/token-sheet.ts'

/**
 * **The installed app** (13c, PHASE4 spec §6.2): the manifest says what Chrome needs, its colours are the
 * tokens', its icons exist, and the service worker caches nothing.
 *
 * Read as text, in Node, like every other guard here. What this cannot see — whether Chrome actually offers
 * the install — was checked in a browser and is recorded with the decision.
 */

const read = (relative: string): string => fs.readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8')

interface Manifest {
  name?: string
  short_name?: string
  start_url?: string
  scope?: string
  display?: string
  lang?: string
  dir?: string
  theme_color?: string
  background_color?: string
  icons?: { src: string; sizes: string; type: string; purpose: string }[]
}

const manifest = JSON.parse(read('../public/manifest.webmanifest')) as Manifest
const indexHtml = read('../index.html')
const viteConfig = read('../../vite.config.ts')
const darkPage = resolveColour(paletteOf(readTokenSheet(read('../design/tokens.css')), 'dark'), '--bg-page')

/** The worker with its comments blanked, so the reasoning written in it cannot trip the checks below. */
const worker = withoutComments(read('../public/sw.js'))

describe('the manifest', () => {
  it('declares a standalone app at the site root, in the default language and direction', () => {
    expect(manifest).toMatchObject({
      name: expect.any(String) as unknown,
      short_name: expect.any(String) as unknown,
      start_url: '/',
      scope: '/',
      display: 'standalone',
      lang: 'fa',
      dir: 'rtl',
    })
  })

  it('takes both colours from the dark page ground, the default theme', () => {
    expect(darkPage).toMatch(/^#[0-9a-f]{6}$/i)
    expect(manifest.theme_color).toBe(darkPage)
    expect(manifest.background_color).toBe(darkPage)
    expect(indexHtml).toContain(`<meta name="theme-color" content="${String(darkPage)}" />`)
  })

  it('names a 192 and a 512 icon and a maskable one — each a file in brand/ that the build publishes', () => {
    const icons = manifest.icons ?? []
    expect(icons.map((icon) => icon.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']))
    expect(icons.some((icon) => icon.purpose === 'maskable')).toBe(true)

    for (const icon of icons) {
      const name = icon.src.replace(/^\//, '')
      expect(fs.existsSync(fileURLToPath(new URL(`../../brand/${name}`, import.meta.url))), `brand/${name}`).toBe(true)
      expect(viteConfig, `vite.config.ts publishes ${name}`).toContain(`'${name}'`)
    }
  })

  it('is linked from index.html, with the favicon', () => {
    expect(indexHtml).toContain('<link rel="manifest" href="/manifest.webmanifest" />')
    expect(indexHtml).toContain('<link rel="icon" href="/favicon.svg" type="image/svg+xml" />')
  })
})

describe('the service worker caches nothing', () => {
  it.each(['caches.open', '.put(', '.addAll(', '.add(', 'cache.match', 'caches.match'])(
    'never calls %s',
    (call) => {
      expect(worker).not.toContain(call)
    },
  )

  it('answers no request except, at most, a navigation', () => {
    const answers = worker.split('respondWith').length - 1
    if (answers === 0) {
      expect(worker).not.toMatch(/addEventListener\(\s*['"]fetch['"]/)
      return
    }
    expect(answers, 'one respondWith, and only for a navigation').toBe(1)
    expect(worker).toMatch(/request\.mode\s*!==?\s*['"]navigate['"]/)
  })

  it('clears any cache it finds', () => {
    expect(worker).toMatch(/caches\s*\.keys\(\)/)
    expect(worker).toMatch(/caches\.delete\(/)
  })
})
