import fs from 'node:fs'
import path from 'node:path'

import { fetch as undiciFetch, ProxyAgent } from 'undici'

import { TelegramSettingsSchema, type TelegramSettings } from '../../shared/schemas/telegram-settings.ts'

/**
 * **Telegram, sent by the journal server** (5L-D part C, owner's brief 2026-10-14, D-553, D-554) — never by the EA or
 * the connector: one HTTPS POST to `api.telegram.org/bot<token>/sendMessage`, through his HTTP proxy when he set one.
 *
 * **The token is a secret, and this file is the whole of where it goes:**
 * - stored in `<data root>/secrets/telegram.json` alone — never the database, so no backup, restore or AI export
 *   carries it (each of those writes only what it names);
 * - put into the request's URL here, and nowhere else;
 * - **every failure is said as a sentence built here** — the status and Telegram's own description, or the network's
 *   error code — with the token replaced by `…<last 4>` in case anything echoed it. The raw error is never logged:
 *   undici's message for a failed request can carry the URL, and the URL carries the token.
 */
export interface TelegramStore {
  read(): TelegramSettings | null
  write(settings: TelegramSettings): void
  remove(): void
}

export const TELEGRAM_FILE = 'telegram.json'

/** The secrets folder's one file for Telegram. A file that is there and cannot be read as settings is reported once and treated as none. */
export function createTelegramStore(secretsRoot: string, report: (cause: unknown) => void = console.error): TelegramStore {
  const file = path.join(secretsRoot, TELEGRAM_FILE)
  let reported = false
  return {
    read() {
      let text: string
      try {
        text = fs.readFileSync(file, 'utf8')
      } catch (cause: unknown) {
        if (cause instanceof Error && 'code' in cause && cause.code === 'ENOENT') return null
        throw cause
      }
      const parsed = TelegramSettingsSchema.safeParse(safeJson(text))
      if (parsed.success) return parsed.data
      if (!reported) report(new Error(`[telegram] ${file} is not settings this journal can read; Telegram is off until it is saved again`))
      reported = true
      return null
    },
    write(settings) {
      fs.mkdirSync(secretsRoot, { recursive: true })
      // Whole or not at all: written beside, then renamed over — a crash never leaves half a secret behind.
      const temporary = `${file}.${String(process.pid)}.tmp`
      fs.writeFileSync(temporary, `${JSON.stringify(TelegramSettingsSchema.parse(settings), null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
      fs.renameSync(temporary, file)
      reported = false
    },
    remove() {
      fs.rmSync(file, { force: true })
    },
  }
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown
  } catch {
    return null
  }
}

export type SendOutcome = { readonly ok: true } | { readonly ok: false; readonly error: string }
export type TelegramSend = (settings: TelegramSettings, text: string) => Promise<SendOutcome>

/** How long one try may take: a proxy that hangs must not hold a try open past its retry. */
const SEND_TIMEOUT_MS = 8_000
/** Telegram refuses a message over 4096 characters. */
export const TELEGRAM_TEXT_MAX = 4096

/** The token as it may appear in anything said about a failure: `…AbCd`. */
export function redact(text: string, token: string): string {
  const masked = `…${token.slice(-4)}`
  return token === '' ? text : text.split(token).join(masked)
}

/** The request Telegram is sent: its address and its body. Pure, so its shape is tested without a network. */
export function telegramRequest(settings: Pick<TelegramSettings, 'token' | 'chat_id'>, text: string): { url: string; body: string } {
  return {
    url: `https://api.telegram.org/bot${settings.token}/sendMessage`,
    body: JSON.stringify({ chat_id: settings.chat_id, text: text.slice(0, TELEGRAM_TEXT_MAX), disable_web_page_preview: true }),
  }
}

type Fetch = (url: string, init: { method: 'POST'; headers: Record<string, string>; body: string; signal: AbortSignal; redirect: 'error'; dispatcher?: ProxyAgent }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>

export function createTelegramSend(fetchImpl: Fetch = undiciFetch): TelegramSend {
  const agents = new Map<string, ProxyAgent>()
  const agentFor = (proxy: string): ProxyAgent => {
    const known = agents.get(proxy)
    if (known !== undefined) return known
    const agent = new ProxyAgent(proxy)
    agents.set(proxy, agent)
    return agent
  }

  return async (settings, text) => {
    const { url, body } = telegramRequest(settings, text)
    try {
      const response = await fetchImpl(url, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body, signal: AbortSignal.timeout(SEND_TIMEOUT_MS), redirect: 'error',
        ...(settings.proxy_url === null ? {} : { dispatcher: agentFor(settings.proxy_url) }),
      })
      if (response.ok) return { ok: true }
      const answer = await response.json().catch(() => null)
      const description = typeof answer === 'object' && answer !== null && 'description' in answer && typeof answer.description === 'string' ? `: ${answer.description}` : ''
      return { ok: false, error: redact(`Telegram answered ${String(response.status)}${description}`, settings.token).slice(0, 200) }
    } catch (cause: unknown) {
      return { ok: false, error: redact(failureOf(cause), settings.token).slice(0, 200) }
    }
  }
}

/** A network failure in a few words — its code, never its message (which can carry the URL). */
function failureOf(cause: unknown): string {
  if (cause instanceof Error && (cause.name === 'TimeoutError' || cause.name === 'AbortError')) return 'no answer from Telegram in time'
  const inner = cause instanceof Error ? (cause.cause ?? cause) : cause
  const code = typeof inner === 'object' && inner !== null && 'code' in inner && typeof inner.code === 'string' && /^[A-Z0-9_]{1,40}$/.test(inner.code) ? inner.code : null
  return code === null ? 'Telegram could not be reached' : `Telegram could not be reached (${code})`
}
