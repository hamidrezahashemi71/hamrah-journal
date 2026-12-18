import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * **Nothing is ever sent without his press on «ارسال»** (E-1, his ruling of 2026-10-22; FAST-PLAN-1's question A, D-1214) — a source
 * scan, for the fast plan's last press opens the send dialog by itself and must never become the send.
 *
 * Red-proofs, each against this file alone: the request answered with a send instead of the dialog; a second caller of
 * `sendPlan` in the client.
 */
const CLIENT = join(import.meta.dirname, '../../../../..')
const read = (path: string): string => readFileSync(join(CLIENT, path), 'utf8')
const sources = (readdirSync(CLIENT, { recursive: true }) as string[]).map((path) => path.replaceAll('\\', '/')).filter((path) => /\.tsx?$/.test(path) && !/\.test\.ts$/.test(path))
/** Code alone: a comment may name what it warns of. */
const code = (text: string): string => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '')

describe('a send', () => {
  it('has one caller in the whole client: the send dialog’s own function, run by its confirm press alone', () => {
    expect(sources.length).toBeGreaterThan(500) // the walk found the client
    const callers = sources.filter((path) => /\bsendPlan\(/.test(code(read(path)).replace(/export async function sendPlan\(/, '')))
    expect(callers).toEqual(['features/plan-executor/SendButton.tsx'])
    const dialog = code(read('features/plan-executor/SendButton.tsx'))
    expect(dialog.match(/\bsendPlan\(/g)).toHaveLength(1)
    const presses = dialog.split(/\r?\n/).filter((line) => /\bsend\(\)/.test(line))
    expect(presses).toHaveLength(1)
    expect(presses[0]).toContain('data-executor-confirm onClick=')
  }, 60_000)

  it('is out of the slides’ reach: they ask core for a dialog, and import nothing of the executor', () => {
    const slides = sources.filter((path) => path.startsWith('features/cards/kinds/plan/fast/'))
    expect(slides.length).toBeGreaterThan(5)
    for (const path of slides) expect(code(read(path)), path).not.toMatch(/plan-executor|shared\/executor|\/api\/executor/)
    expect(code(read('app/sendRequest.ts'))).not.toMatch(/fetch|\/api|features\//)
  })
})
