import { useWords } from '../../../app/locale/useWords.ts'
import { Button } from '../../../design/index.ts'
import { IMAGES_WORDS } from './locale/index.ts'
import type { WaitForImage } from './useWaitForImage.ts'

/**
 * **«منتظر عکس» — the press that arms the image box** (SHOT-1 part B, D-1082): quiet at rest, a ghost beside «چسباندن
 * تصویر»; raised while armed — a secondary, `aria-pressed` — with the box's one status line saying what it waits for
 * (never the colour alone). A second press, or Esc in the card, disarms it. Drawn only where the clipboard can be read.
 */
export function WaitForImageButton({ wait }: { wait: WaitForImage }) {
  const words = useWords(IMAGES_WORDS).drop
  return (
    <Button ref={wait.anchor} variant={wait.armed ? 'secondary' : 'ghost'} size="sm" icon="hourglass" aria-pressed={wait.armed} data-wait-image onClick={wait.toggle}>
      {words.wait}
    </Button>
  )
}
