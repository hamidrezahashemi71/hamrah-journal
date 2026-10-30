/**
 * **Figures in a text, read the same way on both sides of a check** (AI-1B M4, D-806; AI-1C, D-827). Pure.
 *
 * Persian and Arabic digits are read as Latin, so a figure cannot slip past a check in another script; a grouping or
 * decimal comma between digits (`,` `٬` `،`) is dropped, so «2,400» is 2400 and never two small numbers.
 */
const LOCAL_DIGITS = /[۰-۹٠-٩٫]/g

export const latinDigits = (text: string): string =>
  text.replace(LOCAL_DIGITS, (digit) => (digit === '٫' ? '.' : String((digit.charCodeAt(0) - (digit >= '٠' && digit <= '٩' ? 0x0660 : 0x06f0)))))

/** Latin digits, and no separator between two of them. */
export const plainFigures = (text: string): string => latinDigits(text).replace(/(\d)[,٬،](?=\d)/g, '$1')

/** A date, a clock time, or a number — in that order, so a date's or a time's parts are never figures of their own. */
const TOKEN = /\d{4}-\d{2}-\d{2}|\d{1,2}:\d{2}(?::\d{2})?|\d+(?:\.\d+)?/g

/**
 * One figure as one spelling: a clock time's hour padded («9:05» is «09:05»), a number's leading zeros and trailing
 * decimal zeros dropped («05» is «5», «1.50» is «1.5», «2.00» is «2») — the same figure written two ways is still
 * the figure the text holds.
 */
function canonical(token: string): string {
  if (token.includes('-')) return token
  if (token.includes(':')) return token.indexOf(':') === 1 ? `0${token}` : token
  const whole = token.replace(/^0+(?=\d)/, '')
  return whole.includes('.') ? whole.replace(/0+$/, '').replace(/\.$/, '') : whole
}

/**
 * **Every figure a text holds: each date, clock time and number** — signs and units are not part of a figure
 * («−12.40 USD», «1.25 R» and «40%» hold 12.4, 1.25 and 40). No exemption for a small number: «2 trades» holds 2.
 */
export function figuresOf(text: string): string[] {
  return (plainFigures(text).match(TOKEN) ?? []).map(canonical)
}

const IDS = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\b[0-9a-f]{40}\b/gi

/**
 * **The figures a text measures** — its figures with every id taken out first: a row's UUID or a build's commit holds
 * digits that are no figure of the day, and «3» or «71» lifted from one must not pass a check (`data-integrity-reviewer`,
 * AI-1C M1).
 */
export function measuredFiguresOf(text: string): string[] {
  return figuresOf(text.replace(IDS, ' '))
}
