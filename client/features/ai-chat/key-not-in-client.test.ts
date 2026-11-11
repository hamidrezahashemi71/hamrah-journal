import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

/**
 * **The page never holds the key** (AI-1A, owner's input of 2026-10-28, D-795): the server alone calls Claude. So no
 * client source imports the key's store, the SDK or the server's call, none names the API's key header, and none holds a
 * key-shaped string (the hint «sk-ant-…» names only the prefix); and the built bundle in `dist/`, when there is one,
 * holds no key-shaped string and no name of the secret file.
 *
 * Red-proof, against this file alone: `import { createAiKeyStore } from '../../../server/ai/key-store.ts'` added to
 * `box.ts` — the case went red.
 */
const ROOT = fileURLToPath(new URL('../../../', import.meta.url))
const filesUnder = (root: string, keep: (name: string) => boolean): string[] =>
  fs.existsSync(root) ? fs.readdirSync(root, { recursive: true, encoding: 'utf8' }).filter(keep).map((name) => path.join(root, name)) : []

describe('the AI key and the page', () => {
  // A whole-tree scan gets a whole-tree timeout — `no-absence-as-zero.test.ts` says why, with the measurement (PLAN-1).
  it('no client source reaches the key, the SDK or the server’s call', () => {
    const sources = filesUnder(path.join(ROOT, 'client'), (name) => /\.(ts|tsx)$/.test(name) && !name.endsWith('.test.ts'))
    expect(sources.length).toBeGreaterThan(50)
    for (const file of sources) {
      const text = fs.readFileSync(file, 'utf8')
      expect(text, file).not.toMatch(/server\/ai\/(key-store|claude|service|save)\.ts|@anthropic-ai\/sdk|x-api-key|anthropic\.json|sk-ant-[A-Za-z0-9_-]{8}/)
    }
  }, 60_000)

  it('the built bundle, when there is one, holds no key-shaped string', () => {
    for (const file of filesUnder(path.join(ROOT, 'dist'), (name) => /\.(js|html|css|map)$/.test(name))) {
      expect(fs.readFileSync(file, 'utf8'), file).not.toMatch(/sk-ant-[A-Za-z0-9_-]{8}|anthropic\.json|x-api-key/)
    }
  }, 60_000)
})
