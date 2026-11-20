import type { IconDrawing } from '../frames.ts'

/** The same thumb, turned over: «الان نه» (MENTOR-1B). */
export const drawing: IconDrawing = {
  frame: 'line24',
  body: (
    <g transform="rotate(180 12 12)">
      <path d="M7 11v9H4v-9h3Z" />
      <path d="M7 11l4-7a2 2 0 0 1 3 2l-1 4h5a2 2 0 0 1 2 2.3l-1.2 6a2 2 0 0 1-2 1.7H7" />
    </g>
  ),
}
