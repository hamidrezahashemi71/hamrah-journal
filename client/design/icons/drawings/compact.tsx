import type { IconDrawing } from '../frames.ts'

/**
 * Four even lines, close together: every card one row — «فشرده» (UX-11 item 15, D-1064). Drawn here to the pack's
 * standard (24-unit grid, 2-unit stroke, round caps and joins), beside fold all and unfold all, which it joins in one group.
 */
export const drawing: IconDrawing = {
  frame: 'line24',
  body: <path d="M4 6h16M4 10h16M4 14h16M4 18h16" />,
}
