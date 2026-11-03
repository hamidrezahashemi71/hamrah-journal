import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import type { JournalInstance } from '../../shared/sim/instance.ts'
import { TipResponseSchema, type TipResponse } from '../../shared/tips/wire.ts'
import type { TipPalette } from './palette.ts'

/**
 * **The rotation's voice: a window in the screen's lower corner** (MENTOR-1B, SMB7 item 2; the owner's ruling R1) —
 * Windows PowerShell and the WPF it ships with, D-397's route: no dependency, nothing installed. The server runs in his
 * own logon session, the only place a window can show; `tip-window.ps1` draws it, and his press comes back on stdout.
 *
 * Best effort, as the alert toast is: a window that fails is reported, never retried, and the impression it was for
 * stays the record (shown, unanswered). The words and colours travel in environment variables, never in the command.
 * **Off in code** (the file picker's rule, `pick-file.ts`, and D-752's): in the simulator, in any journal under
 * `HAMRAH_DATA_ROOT` — every test run's — and off Windows.
 */
export interface TipWindowRequest {
  readonly text: string
  readonly mentor: string
  readonly seconds: number
  /** The page's language reads right to left: the window sits in the lower-left corner, as the app's toasts do. */
  readonly rtl: boolean
  readonly words: { readonly useful: string; readonly notNow: string; readonly close: string }
  readonly palette: TipPalette
}

export type TipWindow = (request: TipWindowRequest, answered: (response: TipResponse) => void) => void

export const TIP_WINDOW_OFF: TipWindow = () => undefined

const SCRIPT = fileURLToPath(new URL('tip-window.ps1', import.meta.url))

/** A hover pause is his: the child is ended at the latest ten minutes past its own time. */
const SPARE_MS = 10 * 60_000

/**
 * **A text's own direction, as `dir="auto"` reads it** (UX rule 5) — its first strong letter: Persian or Arabic script
 * right to left, Latin left to right, '' with none (the window's own). So «Jeff Holden (SMB)» keeps its parentheses in a
 * Farsi window, and an English lesson reads left to right in one.
 */
export function textDirection(text: string): 'rtl' | 'ltr' | '' {
  for (const character of text) {
    if (/[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/u.test(character)) return 'rtl'
    if (/\p{L}/u.test(character)) return 'ltr'
  }
  return ''
}

export function tipWindowEnv(request: TipWindowRequest): Record<string, string> {
  return {
    HAMRAH_TIP_TEXT: request.text, HAMRAH_TIP_MENTOR: request.mentor, HAMRAH_TIP_SECONDS: String(request.seconds), HAMRAH_TIP_RTL: request.rtl ? '1' : '0',
    HAMRAH_TIP_TEXT_DIR: textDirection(request.text), HAMRAH_TIP_MENTOR_DIR: textDirection(request.mentor),
    HAMRAH_TIP_USEFUL: request.words.useful, HAMRAH_TIP_NOT_NOW: request.words.notNow, HAMRAH_TIP_CLOSE: request.words.close,
    HAMRAH_TIP_GROUND: request.palette.ground, HAMRAH_TIP_EDGE: request.palette.edge, HAMRAH_TIP_INK: request.palette.ink,
    HAMRAH_TIP_QUIET: request.palette.quiet, HAMRAH_TIP_HOVER: request.palette.hover,
  }
}

export function createTipWindow(report: (cause: unknown) => void = console.error): TipWindow {
  return (request, answered) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT], {
      windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], timeout: request.seconds * 1000 + SPARE_MS,
      env: { ...process.env, ...tipWindowEnv(request) },
    })
    let out = ''
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => { out += chunk })
    child.once('error', (cause) => { report(new Error('the tip window could not be started', { cause })) })
    child.once('close', (code) => {
      if (code !== 0 && code !== null) report(new Error(`the tip window was not shown (PowerShell exit ${String(code)})`))
      const response = TipResponseSchema.safeParse(out.trim())
      if (response.success) answered(response.data)
    })
  }
}

/** His journal on Windows has the window; the simulator, a journal under `HAMRAH_DATA_ROOT` and another system do not. */
export function tipWindowFor(env: NodeJS.ProcessEnv, instance: JournalInstance, platform: NodeJS.Platform = process.platform): TipWindow {
  return instance === 'SIM' || (env.HAMRAH_DATA_ROOT?.trim() ?? '') !== '' || platform !== 'win32' ? TIP_WINDOW_OFF : createTipWindow()
}

/** The app's token sheet, read once at start for the window's colours (`palette.ts`); null when it cannot be read. */
export function readTokenSheet(): string | null {
  try {
    return readFileSync(new URL('../../client/design/tokens.css', import.meta.url), 'utf8')
  } catch {
    return null
  }
}
