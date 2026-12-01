import { createContext } from 'react'

import { pictureRefsIn } from '../../../shared/text-marks/picture-refs.ts'
import { TEXT_MARKS_WORDS } from './locale/index.ts'

/**
 * **Where a text's «عکس N» goes** (UX-12 item 5, D-1113) — given by a page that draws the card's pictures beside its text:
 * how many there are, and the way to one (from one). The read screen alone: a feed row's pictures may not be drawn at all.
 */
export interface PictureLinks {
  readonly count: number
  readonly go: (n: number) => void
}

export const PictureLinksContext = createContext<PictureLinks | null>(null)

/** Every installed pack's word for a picture — a reference is read in all of them, whatever the interface's language. */
export const PICTURE_WORDS: readonly string[] = [TEXT_MARKS_WORDS.en, TEXT_MARKS_WORDS.fa].map((words) => words.pictureWord)

/** Whether any of these texts names one of `count` pictures by its number — what a reorder would give another meaning. */
export function mentionsAPicture(texts: readonly string[], count: number): boolean {
  return texts.some((text) => pictureRefsIn(text, PICTURE_WORDS, count).length > 0)
}
