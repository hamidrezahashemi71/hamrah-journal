import { describe, expect, it } from 'vitest'

import { ApiRefusal, ClientRefusal, errorText } from './errors.ts'
import { unwrap } from './useResource.ts'

/**
 * **What a failure says, in each language** (12b-3). A refusal the client wrote carries both languages; anything
 * else is said in its own words, which for the server is English on purpose (D-159).
 */

const PAIR = {
  en: { busy: (count: number): string => `busy with ${String(count)}` },
  fa: { busy: (count: number): string => `مشغول ${String(count)}` },
}

describe('errorText', () => {
  it('says a client refusal in the language asked for, and keeps its English as the message', () => {
    const refusal = ClientRefusal.of(PAIR, (words) => words.busy(3))
    expect(refusal.message).toBe('busy with 3')
    expect(errorText(refusal, 'en', 'fallback')).toBe('busy with 3')
    expect(errorText(refusal, 'fa', 'fallback')).toBe('مشغول 3')
  })

  it("leaves any other error in its own words, whichever language is in force (D-159)", () => {
    const server = new Error('profit_minor: a NOTE card carries no profit_minor')
    expect(errorText(server, 'fa', 'fallback')).toBe('profit_minor: a NOTE card carries no profit_minor')
    expect(errorText(server, 'en', 'fallback')).toBe('profit_minor: a NOTE card carries no profit_minor')
  })

  it('says the fallback when what was thrown is not an error', () => {
    expect(errorText('nope', 'fa', 'کارت ذخیره نشد.')).toBe('کارت ذخیره نشد.')
  })
})

describe('unwrap', () => {
  it('refuses a response with no sentence of its own as a client refusal, in the language in force', async () => {
    const cause = await unwrap(new Response('not json', { status: 502 })).catch((thrown: unknown) => thrown)
    expect(cause).toBeInstanceOf(ClientRefusal)
    expect(cause instanceof Error ? cause.message : null).toBe('Request failed (502)')
    expect(errorText(cause, 'fa', '')).toBe('درخواست ناموفق بود (502)')
  })

  it("passes the server's own sentence through untouched", async () => {
    const response = new Response(JSON.stringify({ error: 'a LONG stop must be below the entry' }), { status: 400 })
    const cause = await unwrap(response).catch((thrown: unknown) => thrown)
    expect(cause).not.toBeInstanceOf(ClientRefusal)
    expect(errorText(cause, 'fa', '')).toBe('a LONG stop must be below the entry')
    expect(cause).not.toBeInstanceOf(ApiRefusal)
    expect(String(cause)).toBe('Error: a LONG stop must be below the entry')
  })

  // PAUSE-1 (D-1120): a code beside the sentence is kept for the page — the sentence and the name exactly as before.
  it('keeps a refusal\'s code and the body beside the server\'s sentence', async () => {
    const body = { error: 'the day is paused — no new plan until the pause ends', refused: 'PAUSED', until: { span: 'TIMED', ends_at: '2026-12-02T12:30:00.000Z' } }
    const cause = await unwrap(new Response(JSON.stringify(body), { status: 409 })).catch((thrown: unknown) => thrown)
    expect(cause).toBeInstanceOf(ApiRefusal)
    expect(cause).toMatchObject({ message: body.error, refused: 'PAUSED', detail: body })
    expect(String(cause)).toBe(`Error: ${body.error}`)
    expect(errorText(cause, 'fa', '')).toBe(body.error)
  })
})
