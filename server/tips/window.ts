import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import type { JournalInstance } from '../../shared/sim/instance.ts'
import type { Theme } from '../../shared/theme.ts'
import { DESK_OPEN_WORDS, TIP_ANSWER_WORDS } from '../../shared/tips/words.ts'
import { TipResponseSchema, type TipResponse } from '../../shared/tips/wire.ts'
import type { DeskSound } from './chime.ts'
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
 * Telegram. DESK-NOTIFY-1 (D-1095) added `stay: 'timed'`, `open`, `sound` and `calmHeld`, and ORDER-END-1 part 2 (D-1138) a
 * second sound, `end`, and nothing else — no switch is
 * ever the door's: each caller checks its own before calling, and a refused cancel has none. The executor declares its
 * own narrower `say` (`CancelNoticeDoor`), to which this wider one is assignable — so none of this touched it.
 */
export interface DeskNoticeRequest {
  /** One or more lines, each one text line, drawn in its own direction (`textDirection`). */
  readonly lines: readonly string[]
  /** The quiet line under them, where a tip's mentor sits. */
  readonly quiet: string
  /** `danger`: a leading ✖ in `--danger` (a refused cancel); `none`: no mark. */
  readonly mark: 'danger' | 'none'
  /**
   * `until-closed`: no countdown and no kill timer — it stays until × (a refused cancel; a plan's fill, his ruling of
   * 2026-11-24 06:55). `timed`: a tip's `window_seconds`, read from the tips' store at each call, paused under the pointer.
   */
  readonly stay: 'until-closed' | 'timed'
  /** The window's one press opens this address — this journal's origin and a `#/accounts/…` hash, nothing else (`opensThisJournal`). */
  readonly open?: string
  /** The journal's own sound (`chime.ts`), played once as the window appears: a fill's chime, or an order's end (D-1138). */
  readonly sound?: DeskSound
}

export interface DeskDoor {
  /** Never throws: a window that cannot be drawn is reported and never retried. */
  say(request: DeskNoticeRequest): void
  /** S5, the tips' own hold (`rotationHeld`): a journal dialog open, or within a minute of the open-position count changing. */
  calmHeld(accountId: string, nowMs: number): boolean
}

/** Wherever the window is off — the simulator, any journal under `HAMRAH_DATA_ROOT`, another system — so is the door. */
export const DESK_DOOR_OFF: DeskDoor = { say: () => undefined, calmHeld: () => false }

/** What the window draws for a notice: its lines in place of a tip's text, its one press or none, the app's colours. */
export interface NoticeWindowRequest extends Omit<DeskNoticeRequest, 'sound'> {
  readonly rtl: boolean
  readonly close: string
  readonly palette: TipPalette
  /** How long a `timed` notice stays — the tips' `window_seconds`; not read for one that stays until ×. */
  readonly seconds: number
  /** The press's words, beside `open`. */
  readonly openWord: string
  /** The chime's file (`chimeFileIn`); absent, the window is silent. */
  readonly soundPath?: string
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
 * so a tip's `HAMRAH_TIP_TEXT` path is untouched; both answer words empty; its one press (`HAMRAH_TIP_OPEN` and its
 * words) or none; `0` seconds when it stays until × (no countdown), a tip's seconds when timed; the chime's file or none;
 * the mark's colour, or none.
 */
export function noticeWindowEnv(request: NoticeWindowRequest): Record<string, string> {
  const lines = request.lines.map(oneLine)
  const open = request.open ?? ''
  return {
    HAMRAH_TIP_TEXT: '', HAMRAH_TIP_TEXT_DIR: '', HAMRAH_TIP_LINES: lines.join('\n'), HAMRAH_TIP_LINE_DIRS: lines.map(textDirection).join('\n'),
    HAMRAH_TIP_MENTOR: oneLine(request.quiet), HAMRAH_TIP_MENTOR_DIR: textDirection(request.quiet), HAMRAH_TIP_RTL: request.rtl ? '1' : '0',
    HAMRAH_TIP_SECONDS: request.stay === 'timed' ? String(request.seconds) : '0',
    HAMRAH_TIP_USEFUL: '', HAMRAH_TIP_NOT_NOW: '', HAMRAH_TIP_CLOSE: request.close, HAMRAH_TIP_MARK: request.mark === 'danger' ? request.palette.mark : '',
    HAMRAH_TIP_OPEN: open, HAMRAH_TIP_OPEN_WORD: open === '' ? '' : request.openWord, HAMRAH_TIP_SOUND: request.soundPath ?? '',
    HAMRAH_TIP_GROUND: request.palette.ground, HAMRAH_TIP_EDGE: request.palette.edge, HAMRAH_TIP_INK: request.palette.ink,
    HAMRAH_TIP_QUIET: request.palette.quiet, HAMRAH_TIP_HOVER: request.palette.hover,
  }
}

const isNotice = (request: TipWindowRequest | NoticeWindowRequest): request is NoticeWindowRequest => 'lines' in request

/**
 * How long the window's child may live: a tip or a timed notice, its seconds and ten minutes for his hover; **a notice
 * that stays until ×, no kill timer at all** — `seconds * 1000 + SPARE_MS` would end it after ten minutes (DESK-NOTIFY-1's
 * plan §13, item 3).
 */
export function lifeOf(request: TipWindowRequest | NoticeWindowRequest): { readonly timeout?: number } {
  return isNotice(request) && request.stay === 'until-closed' ? {} : { timeout: request.seconds * 1000 + SPARE_MS }
}

/** The one shape a notice's press may open: a loopback journal's page — `tip-window.ps1` checks the same before it opens. */
const JOURNAL_PAGE = /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d{1,5})?\/#\/accounts\/[\w./?=-]+$/

/**
 * **May a notice's press open this?** Only this journal's own origin, on a `#/accounts/…` page (the plan's §2.5, scope-
 * warden's cut 8: the double check) — never another host, a file, a script, or anything with a space or a quote in it.
 */
export function opensThisJournal(address: string, origin: string): boolean {
  return JOURNAL_PAGE.test(address) && address.startsWith(`${origin.replace(/\/+$/u, '')}/#/accounts/`)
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

/** What the door is built from — the tips' window, colours, theme, language and hold (`mountTips`). */
export interface DeskDoorDeps {
  readonly window: TipWindow
  readonly palette: (theme: Theme) => TipPalette | null
  readonly theme: () => Theme
  readonly language: () => 'fa' | 'en'
  readonly report: (cause: unknown) => void
  /** The tips' `window_seconds`, read at each call — a timed notice stays as long as a tip (DESK-NOTIFY-1). */
  readonly seconds: () => number
  /** This journal's own origin — the only one a notice's press may open. */
  readonly origin: string
  /** A sound's file, written once a process (`soundFilesIn`); null — none, the window is drawn silent. */
  readonly chime: (sound: DeskSound) => string | null
  /** S5, the tips' own hold for an account at an instant (`rotationHeld` over the tips' memory). */
  readonly held: (accountId: string, nowMs: number) => boolean
}

/**
 * **The door, over the window** — the colours of the theme the page last reported, the side of its language, the tips' own
 * «بستن» for the ×. A notice's answer is never read (`answered` is a no-op: it writes no tip impression). A window that
 * cannot wear the app's colours is said once and not drawn; one that throws is reported. Never retried. A press that
 * would open anything but this journal's own page is left out and said (`opensThisJournal`); the notice is still drawn.
 */
export function deskDoorOf(deps: DeskDoorDeps): DeskDoor {
  let saidNoPalette = false
  return {
    say({ sound, open, ...request }) {
      try {
        const colours = deps.palette(deps.theme())
        if (colours === null) {
          if (!saidNoPalette) deps.report(new Error('[desk] the window cannot read the app’s colours from tokens.css — the notice is not shown'))
          saidNoPalette = true
          return
        }
        const spoken = deps.language()
        const allowed = open !== undefined && opensThisJournal(open, deps.origin)
        if (open !== undefined && !allowed) deps.report(new Error(`[desk] a notice's press may open only this journal's own page — left out: ${open}`))
        const soundPath = sound === undefined ? null : deps.chime(sound)
        deps.window({
          ...request, rtl: spoken === 'fa', close: TIP_ANSWER_WORDS[spoken].close, palette: colours, seconds: deps.seconds(), openWord: DESK_OPEN_WORDS[spoken],
          ...(allowed ? { open } : {}), ...(soundPath === null ? {} : { soundPath }),
        }, () => undefined)
      } catch (cause: unknown) {
        deps.report(cause)
      }
    },
    calmHeld: (accountId, nowMs) => deps.held(accountId, nowMs),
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
