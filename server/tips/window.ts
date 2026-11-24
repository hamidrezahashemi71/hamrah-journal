import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import type { JournalInstance } from '../../shared/sim/instance.ts'
import type { Theme } from '../../shared/theme.ts'
import { TIP_ANSWER_WORDS } from '../../shared/tips/words.ts'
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

/**
 * **One notice of the journal for the desktop window — the journal's one desktop door** (EXEC-CANCEL-1, D-1090; built as
 * DESK-NOTIFY-1's plan §2.1 asks, so that session only adds to it). Never a tip, never a Windows notification, never
 * Telegram. DESK-NOTIFY-1 adds `stay: 'timed'`, `open`, `sound` and `calmHeld` — no switch is ever the door's: each
 * caller checks its own before calling, and a refused cancel has none.
 */
export interface DeskNoticeRequest {
  /** One or more lines, each one text line, drawn in its own direction (`textDirection`). */
  readonly lines: readonly string[]
  /** The quiet line under them, where a tip's mentor sits. */
  readonly quiet: string
  /** `danger`: a leading ✖ in `--danger` (a refused cancel); `none`: no mark. */
  readonly mark: 'danger' | 'none'
  /** `until-closed`: no countdown and no kill timer — it stays until ×. */
  readonly stay: 'until-closed'
}

export interface DeskDoor {
  /** Never throws: a window that cannot be drawn is reported and never retried. */
  say(request: DeskNoticeRequest): void
}

/** Wherever the window is off — the simulator, any journal under `HAMRAH_DATA_ROOT`, another system — so is the door. */
export const DESK_DOOR_OFF: DeskDoor = { say: () => undefined }

/** What the window draws for a notice: its lines in place of a tip's text, no answer row, the app's colours. */
export interface NoticeWindowRequest extends DeskNoticeRequest {
  readonly rtl: boolean
  readonly close: string
  readonly palette: TipPalette
}

export type TipWindow = (request: TipWindowRequest | NoticeWindowRequest, answered: (response: TipResponse) => void) => void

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

/** One text line each: a line break inside one would split it in the window (the variable's lines are its lines). */
const oneLine = (text: string): string => text.replace(/[\r\n]+/gu, ' ')

/**
 * **A notice's variables** — its lines in their own (`HAMRAH_TIP_LINES`, one per line, `HAMRAH_TIP_LINE_DIRS` beside them),
 * so a tip's `HAMRAH_TIP_TEXT` path is untouched; both answer words empty (no answer row); `0` seconds (no countdown); the
 * mark's colour, or none.
 */
export function noticeWindowEnv(request: NoticeWindowRequest): Record<string, string> {
  const lines = request.lines.map(oneLine)
  return {
    HAMRAH_TIP_TEXT: '', HAMRAH_TIP_TEXT_DIR: '', HAMRAH_TIP_LINES: lines.join('\n'), HAMRAH_TIP_LINE_DIRS: lines.map(textDirection).join('\n'),
    HAMRAH_TIP_MENTOR: oneLine(request.quiet), HAMRAH_TIP_MENTOR_DIR: textDirection(request.quiet), HAMRAH_TIP_SECONDS: '0', HAMRAH_TIP_RTL: request.rtl ? '1' : '0',
    HAMRAH_TIP_USEFUL: '', HAMRAH_TIP_NOT_NOW: '', HAMRAH_TIP_CLOSE: request.close, HAMRAH_TIP_MARK: request.mark === 'danger' ? request.palette.mark : '',
    HAMRAH_TIP_GROUND: request.palette.ground, HAMRAH_TIP_EDGE: request.palette.edge, HAMRAH_TIP_INK: request.palette.ink,
    HAMRAH_TIP_QUIET: request.palette.quiet, HAMRAH_TIP_HOVER: request.palette.hover,
  }
}

const isNotice = (request: TipWindowRequest | NoticeWindowRequest): request is NoticeWindowRequest => 'lines' in request

/**
 * How long the window's child may live: a tip, its seconds and ten minutes for his hover; **a notice that stays until ×,
 * no kill timer at all** — `seconds * 1000 + SPARE_MS` would end it after ten minutes (DESK-NOTIFY-1's plan §13, item 3).
 */
export function lifeOf(request: TipWindowRequest | NoticeWindowRequest): { readonly timeout?: number } {
  return isNotice(request) ? {} : { timeout: request.seconds * 1000 + SPARE_MS }
}

export function createTipWindow(report: (cause: unknown) => void = console.error): TipWindow {
  return (request, answered) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT], {
      windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], ...lifeOf(request),
      env: { ...process.env, ...(isNotice(request) ? noticeWindowEnv(request) : tipWindowEnv(request)) },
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

/**
 * **The door, over the window** — the colours of the theme the page last reported, the side of its language, the tips' own
 * «بستن» for the ×. A notice's answer is never read (`answered` is a no-op: it writes no tip impression). A window that
 * cannot wear the app's colours is said once and not drawn; one that throws is reported. Never retried.
 */
export function deskDoorOf(window: TipWindow, palette: (theme: Theme) => TipPalette | null, theme: () => Theme, language: () => 'fa' | 'en', report: (cause: unknown) => void): DeskDoor {
  let saidNoPalette = false
  return {
    say(request) {
      try {
        const colours = palette(theme())
        if (colours === null) {
          if (!saidNoPalette) report(new Error('[desk] the window cannot read the app’s colours from tokens.css — the notice is not shown'))
          saidNoPalette = true
          return
        }
        const spoken = language()
        window({ ...request, rtl: spoken === 'fa', close: TIP_ANSWER_WORDS[spoken].close, palette: colours }, () => undefined)
      } catch (cause: unknown) {
        report(cause)
      }
    },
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
