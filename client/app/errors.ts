import type { Language } from './language.ts'
import type { LocalePair } from './locale/useWords.ts'
import { wordsFor, type Words } from './locale/words.ts'

/**
 * **A refusal the client writes itself, carrying its words rather than one language's text** —
 * `FARSI_COPY_REVIEW.md` §6 and §12, 12b-3.
 *
 * Most sentences reach the screen from a component, which reads its words by context. These do not. They are
 * thrown from plain functions far from any component — `unwrap` for a response with no sentence of its own, an
 * upload refused the same way, a save that finds a screenshot still being measured — and caught where the
 * message is shown. The throw site cannot know the language: it is one value, read once and provided by context
 * (D-163), and a throw site reading storage would be a second reader. So the error carries both, and the place
 * that shows it asks for the language in force (`useErrorText`).
 *
 * `message` stays the English sentence, unchanged: `staged.test.ts` pins one, and a console reads it.
 *
 * A refusal the **server** wrote is a plain `Error` and stays English (D-159).
 */
/**
 * **A refusal the server wrote WITH A CODE** (PAUSE-1, D-1120) — `{ error, refused, … }`: `message` the server's English, as
 * a plain refusal's (D-159), `refused` the code the page turns into his words (C3), `detail` the body as sent. Its `name` is
 * left `Error`'s, so whatever showed or logged a refusal before shows it exactly as before.
 */
export class ApiRefusal extends Error {
  readonly refused: string
  readonly detail: Readonly<Record<string, unknown>>

  constructor(message: string, refused: string, detail: Readonly<Record<string, unknown>>) {
    super(message)
    this.refused = refused
    this.detail = detail
  }
}

export class ClientRefusal extends Error {
  private readonly say: (language: Language) => string

  private constructor(say: (language: Language) => string) {
    super(say('en'))
    this.name = 'ClientRefusal'
    this.say = say
  }

  static of<T>(pair: LocalePair<T>, pick: (words: Words<T>) => string): ClientRefusal {
    return new ClientRefusal((language) => pick(wordsFor(pair, language)))
  }

  in(language: Language): string {
    return this.say(language)
  }
}

/** Pure half of `useErrorText`, so what each kind of failure says is a unit test. */
export function errorText(cause: unknown, language: Language, fallback: string): string {
  if (cause instanceof ClientRefusal) return cause.in(language)
  return cause instanceof Error ? cause.message : fallback
}
