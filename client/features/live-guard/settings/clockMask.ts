/**
 * **A clock box that writes its own colon** (UX-3 item 1): `2355` is `23:55`. Pure — what the box should show for what
 * was just typed into it. For the thresholds form's three clock boxes only; the card's Time box keeps its own on-blur
 * normaliser (owner's ruling, 2026-10-11), because that one is typed many times a day and takes `9:30` as it is.
 *
 * Digits only, four at most, and the colon after the second once there is a third — so a backspace over the third digit
 * takes the colon with it and never sticks on it. **Nothing is guessed from digits alone** (`scope-warden`): `930` is
 * `93:0`, refused on save, and nine thirty is typed `0930`. A colon he typed himself after one digit is his own
 * statement of where the hour ends — `9:00` was always a time this form took — so that hour is padded.
 *
 * It does not judge the time: `25:99` passes through, and `readClock` refuses it on save with the sentence it always had.
 */
const digitsOf = (text: string): string => text.replace(/[^0-9]/g, '')

export function maskClock(text: string): string {
  const colon = text.indexOf(':')
  const hours = colon === -1 ? '' : digitsOf(text.slice(0, colon))
  const typed = colon === -1 ? digitsOf(text) : `${hours.length === 1 ? '0' : ''}${hours}${digitsOf(text.slice(colon + 1))}`
  const digits = typed.slice(0, 4)
  return digits.length > 2 ? `${digits.slice(0, 2)}:${digits.slice(2)}` : digits
}
