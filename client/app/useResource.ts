import { useCallback, useEffect, useState } from 'react'

import { COMMON_WORDS } from '../design/locale/index.ts'
import { DAY_CHANGED } from './dayChanged.ts'
import { ApiRefusal, ClientRefusal } from './errors.ts'
import { useErrorText, useWords } from './locale/useWords.ts'

/**
 * Reading from the API, with nothing between the component and `fetch` but a request that knows
 * how to cancel itself.
 *
 * Deliberately NOT a cache. `SPEC.md` §2 rules out a state-management library, and a cache is
 * where a hand-rolled data layer quietly becomes one — key invalidation, staleness policy, a
 * store. One user on one machine talking to a SQLite file over loopback does not need it, and
 * every read staying honest is worth more here than every read being fast.
 *
 * Staleness after a write is the write bus's (`dayChanged.ts`, UX-7 item 4): a read the day view makes opts in with
 * `refetch: 'on-day-change'` and reads again whenever a write is announced — still no cache, still no key.
 *
 * What it does solve is **staleness of a different kind**: clicking through months faster than
 * the API answers must never let an earlier response overwrite a later one. Each run aborts the
 * one before it and ignores its own result if it has already been superseded — a bug that is
 * invisible on a fast local machine and obvious the first time it is not.
 */

export interface Resource<T> {
  data: T | null
  error: string | null
  loading: boolean
  /** Re-read after a write. The caller decides when data is stale, because it knows. */
  reload: () => void
}

/**
 * `refetch: 'on-day-change'` — a read the day view makes: read again on every write the bus announces (UX-7 item 4,
 * D-845, `dayChanged.ts`). Absent: read on its deps and on `reload` only, as before.
 */
export interface ResourceOptions {
  readonly refetch?: 'on-day-change'
}

export function useResource<T>(
  read: (signal: AbortSignal) => Promise<T>,
  // Primitive dependencies, so a caller cannot accidentally re-run this on every render by
  // passing a fresh object (`rerender-dependencies`).
  deps: readonly (string | number | null)[],
  options: ResourceOptions = {},
): Resource<T> {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [nonce, setNonce] = useState(0)
  const errorText = useErrorText()
  const common = useWords(COMMON_WORDS)

  const reload = useCallback(() => {
    setNonce((value) => value + 1)
  }, [])

  const refetch = options.refetch ?? null
  useEffect(() => {
    if (refetch !== 'on-day-change') return
    window.addEventListener(DAY_CHANGED, reload)
    return () => {
      window.removeEventListener(DAY_CHANGED, reload)
    }
  }, [refetch, reload])

  useEffect(() => {
    const controller = new AbortController()
    let superseded = false

    setLoading(true)
    setError(null)

    read(controller.signal)
      .then((result) => {
        if (superseded) return
        setData(result)
      })
      .catch((cause: unknown) => {
        // An abort is this hook doing its job, not a failure worth showing anyone.
        if (superseded || controller.signal.aborted) return
        setError(errorText(cause, common.somethingWrong))
      })
      .finally(() => {
        if (!superseded) setLoading(false)
      })

    return () => {
      superseded = true
      controller.abort()
    }
    // `read` is intentionally not a dependency: it is a closure rebuilt every render, and the
    // primitive deps below are what actually determine which request should be in flight.
  }, [...deps, nonce])

  return { data, error, loading, reload }
}

/**
 * Turn a `fetch` Response into either data or a message worth reading.
 *
 * The API answers a rejected write with `{ error }` (D-025), so the message a person sees is the
 * one the server actually gave — "profit_minor: a NOTE card carries no profit_minor" — rather
 * than "Request failed with status 400". That sentence stays the server's, and English (D-159); only the
 * fallback for a response with none is the client's own, and so is said in the language in force (12b-3).
 */
export async function unwrap<T>(response: Response): Promise<T> {
  if (response.ok) return (await response.json()) as T

  const body: unknown = await response.json().catch(() => null)
  if (typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string') {
    // A code beside the sentence (PAUSE-1, D-1120): kept for the page; the sentence and the error's name exactly as before.
    if ('refused' in body && typeof body.refused === 'string') throw new ApiRefusal(body.error, body.refused, body)
    throw new Error(body.error)
  }
  throw ClientRefusal.of(COMMON_WORDS, (words) => words.requestFailed(response.status))
}
