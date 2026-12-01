import { useEffect, useRef, useState, type Ref } from 'react'

import { useWords } from '../../app/locale/useWords.ts'
import { IconButton } from '../../design/index.ts'
import { READ_WORDS } from './locale/index.ts'
import { nextSize, offersSmaller, type ShotSize } from './pictures.ts'
import styles from './ReadShot.module.css'

/**
 * **One of the card's pictures on the read screen, in its three sizes** (UX-12 item 4, D-1112; the owner's ruling of
 * 2026-11-23 14:34): at its own pixels and never wider than the text; a press smaller still and a second press back; and
 * one quiet icon at its corner for the full view. It wears its number, so he knows what «عکس 2» in the text names.
 *
 * The size is this screen's alone and never stored. Whether a smaller one exists is measured — the picture as drawn
 * against the small size, whenever either changes — never read from the row: 206 of his 530 pictures have no width there.
 */
interface ReadShotProps {
  /** From zero, as the list has it; drawn and named from one. */
  at: number
  src: string
  /** A link in the text just went to it — outlined while this holds (item 5). */
  marked: boolean
  onFull: (at: number) => void
}

export function ReadShot({ at, src, marked, onFull }: ReadShotProps) {
  const [size, setSize] = useState<ShotSize>('default')
  const [offered, setOffered] = useState(false)
  const picture = useRef<HTMLImageElement>(null)
  const ruler = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const [image, small] = [picture.current, ruler.current]
    if (image === null || small === null || size !== 'default') return undefined
    // Drawn as large as it will be only while it is at its default size; a decoded picture and a resized window both call.
    const watch = new ResizeObserver(() => { setOffered(offersSmaller(image.clientWidth, small.clientWidth)) })
    watch.observe(image)
    return () => { watch.disconnect() }
  }, [size])

  return (
    <ShotView at={at} src={src} size={size} offered={offered} marked={marked} picture={picture} ruler={ruler} onPress={() => { setSize(nextSize(size, offered)) }} onFull={() => { onFull(at) }} />
  )
}

/** What it draws, with nothing measured — what the unit test holds. */
export function ShotView({ at, src, size, offered, marked, picture, ruler, onPress, onFull }: {
  at: number
  src: string
  size: ShotSize
  offered: boolean
  marked: boolean
  picture?: Ref<HTMLImageElement>
  ruler?: Ref<HTMLSpanElement>
  onPress: () => void
  onFull: () => void
}) {
  const words = useWords(READ_WORDS)
  const name = words.image(at + 1)
  return (
    <li className={styles.item} data-read-shot={at} data-size={size} data-picture-marked={marked ? '' : undefined}>
      <button
        type="button"
        className={styles.shot}
        // The number, then what a press does. One with no smaller size is a picture: named, never a press or a stop of the Tab key.
        aria-label={offered ? `${name} · ${size === 'default' ? words.smaller : words.normalSize}` : name}
        aria-disabled={offered ? undefined : true}
        tabIndex={offered ? undefined : -1}
        data-offered={offered ? '' : undefined}
        onClick={onPress}
      >
        {/* Loaded with the page, not as it is scrolled to: a link to picture 3 must land on it, not on where it was. */}
        <img ref={picture} src={src} alt="" decoding="async" />
      </button>
      <span className={styles.number} aria-hidden="true" data-shot-number>{name}</span>
      <span className={styles.corner}>
        <IconButton icon="expand" size="mark" label={words.fullScreen} data-read-full={at} onClick={onFull} />
      </span>
      <span ref={ruler} className={styles.ruler} aria-hidden="true" />
    </li>
  )
}
