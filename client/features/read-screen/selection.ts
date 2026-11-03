/**
 * **What he selected, as a run of the card's text** (READ-1) — the pure core and a thin reading of the DOM.
 *
 * The read screen draws the text through `MarkedText`, which adds and changes no character, so the length of the text
 * from the start of its box to a point of the selection IS that point's offset in the stored text — the same UTF-16
 * units a mark is kept in. The core puts a backwards selection right, keeps it inside the text, and widens an end that
 * falls between the two halves of one character (an emoji), so no mark can cut one.
 */
const isHigh = (code: number): boolean => code >= 0xd800 && code <= 0xdbff

export function markRange(text: string, anchor: number, focus: number): { readonly start: number; readonly end: number } | null {
  let start = Math.max(0, Math.min(anchor, focus, text.length))
  let end = Math.min(text.length, Math.max(anchor, focus, 0))
  if (start > 0 && start < text.length && isHigh(text.charCodeAt(start - 1))) start -= 1
  if (end > 0 && end < text.length && isHigh(text.charCodeAt(end - 1))) end += 1
  return end > start ? { start, end } : null
}

/** The selection's two points as offsets in `box`'s text — or null when nothing is selected inside it. */
export function selectionIn(box: HTMLElement): { readonly anchor: number; readonly focus: number } | null {
  const selection = window.getSelection()
  if (selection === null || selection.rangeCount === 0 || selection.isCollapsed) return null
  const { anchorNode, focusNode } = selection
  if (anchorNode === null || focusNode === null || !box.contains(anchorNode) || !box.contains(focusNode)) return null
  const offsetOf = (node: Node, offset: number): number => {
    const range = document.createRange()
    range.setStart(box, 0)
    range.setEnd(node, offset)
    return range.toString().length
  }
  return { anchor: offsetOf(anchorNode, selection.anchorOffset), focus: offsetOf(focusNode, selection.focusOffset) }
}

/**
 * Selects `start`–`end` of `box`'s text again — after his mark re-drew the runs the old selection was in, so a size and a
 * colour go on the same words in two presses without selecting them twice.
 */
export function selectIn(box: HTMLElement, start: number, end: number): void {
  const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  let at = 0
  let started = false
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const length = node.textContent?.length ?? 0
    if (!started && start <= at + length) {
      range.setStart(node, start - at)
      started = true
    }
    if (started && end <= at + length) {
      range.setEnd(node, end - at)
      break
    }
    at += length
  }
  const selection = window.getSelection()
  if (selection === null || !started) return
  selection.removeAllRanges()
  selection.addRange(range)
}
