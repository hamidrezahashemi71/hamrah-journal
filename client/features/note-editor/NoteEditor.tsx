import { baseKeymap } from 'prosemirror-commands'
import { history, redo, undo } from 'prosemirror-history'
import { keymap } from 'prosemirror-keymap'
import { EditorState, type Command } from 'prosemirror-state'
import { EditorView } from 'prosemirror-view'
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode, type Ref } from 'react'

import { BLOCKS, DIRECTIONS, textDirection, type BlockName, type Direction } from '../../../shared/text-blocks/blocks.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import { imageFilesFrom } from '../cards/images/clipboard.ts'
import { FormatBar } from '../read-screen/FormatBar.tsx'
import { applyChange, backspace, enterKeeping, newlinesAsParagraphs, selectedParagraphs, setBlock, setDirection, toggleBold } from './commands.ts'
import { bodyOffset, docOf, textOf, textSlice, type NoteText } from './doc.ts'
import { NOTE_EDITOR_WORDS } from './locale/index.ts'
import styles from './NoteEditor.module.css'

/**
 * **The #note editor's page** (NOTE-1A, the brief's item 1; D-964) — ProseMirror's view over `schema.ts`, the paragraph
 * row (heading, subheading, list, numbered list, quote, code; right to left, left to right; full screen) and READ-1's own
 * bar (size, colour, bold), docked at the foot as on the read screen, with the autosave's line.
 *
 * His text is what `textOf` says the document is, read **when it is asked for** (`text()`) — the dialog's Esc reads it at
 * the keypress (D-967), never a copy one render behind. Pasted text comes in as plain lines; a clipboard holding a
 * screenshot is the card form's, as it has always been (the form's paste takes it). Ctrl+S keeps the dialog open
 * (`onKeep`); Ctrl+Enter and Esc are the form's and the dialog's, as in every card form.
 */
export interface NoteEditorHandle {
  readonly text: () => NoteText
  readonly replace: (text: NoteText) => void
  /** Take in a change the page made to the text that ProseMirror has not read yet — before the dialog asks (D-967). */
  readonly sync: () => void
}

/**
 * **ProseMirror reads the page's changes from a MutationObserver, a moment after they happen** — so a change and an Esc in
 * one task would find its document one step behind the page. `domObserver.flush()` reads them now. It is the view's own,
 * not in its typings: the version is pinned (D-964), and were it gone, this does nothing and the document is at worst
 * one microtask behind, as it always is between two of his key presses.
 */
function flushPage(view: EditorView): void {
  ;(view as unknown as { domObserver?: { flush?: () => void } }).domObserver?.flush?.()
}

interface NoteEditorProps {
  initial: NoteText
  /** The box's name, the card form's own word for it («یادداشت»). */
  label: string
  onChange: (text: NoteText) => void
  onKeep: () => void
  full: boolean
  onFull: () => void
  /** The autosave's line, at the foot's end. */
  status: ReactNode
  handle: Ref<NoteEditorHandle>
}

/**
 * **Where ProseMirror brings his caret into view** (UX-13 item 4, D-1163). The page can be 80 % of the window, and where the
 * dialog scrolls, the bars under the page and the form's Save row are stuck at its foot (`.foot`): a caret brought "into
 * view" at the dialog's foot would sit under them. Below, the room kept is theirs and 8 px more, read at each scroll — the
 * bars wrap with the width, and a refusal makes the Save row taller. ProseMirror's threshold (when it scrolls) and its
 * margin (how far) alike; in the page's own scroll it only starts a few lines early.
 */
function caretRoom(foot: { readonly current: HTMLElement | null }): { top: number; right: number; bottom: number; left: number } {
  return {
    top: 8,
    right: 8,
    left: 8,
    get bottom() {
      const own = foot.current
      if (own === null) return 8
      const save = own.closest('form')?.querySelector<HTMLElement>('[data-action-row]')
      return 8 + own.offsetHeight + (save?.offsetHeight ?? 0)
    },
  }
}

const keep = (event: MouseEvent): void => { event.preventDefault() } // a press never takes the selection away
const BASE = Object.fromEntries(Object.entries(baseKeymap).filter(([key]) => !['Enter', 'Backspace', 'Mod-Enter'].includes(key)))

function stateOf(text: NoteText, onKeep: () => void): EditorState {
  const save: Command = () => { onKeep(); return true }
  return EditorState.create({
    doc: docOf(text),
    plugins: [
      history(),
      keymap({ Enter: enterKeeping, Backspace: backspace, 'Mod-b': toggleBold, 'Mod-z': undo, 'Mod-y': redo, 'Shift-Mod-z': redo, 'Mod-s': save }),
      keymap(BASE),
      newlinesAsParagraphs,
    ],
  })
}

export function NoteEditor({ initial, label, onChange, onKeep, full, onFull, status, handle }: NoteEditorProps) {
  const words = useWords(NOTE_EDITOR_WORDS)
  const host = useRef<HTMLDivElement>(null)
  const foot = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const latest = useRef({ onChange, onKeep })
  useLayoutEffect(() => { latest.current = { onChange, onKeep } })
  const [state, setState] = useState<EditorState | null>(null)

  useEffect(() => {
    if (host.current === null) return
    const room = caretRoom(foot)
    const made = new EditorView(host.current, {
      state: stateOf(initial, () => { latest.current.onKeep() }),
      scrollThreshold: room,
      scrollMargin: room,
      attributes: (now) => ({ role: 'textbox', 'aria-multiline': 'true', 'aria-label': label, class: styles.surface ?? '', dir: textDirection(textOf(now.doc).body) ?? 'auto', 'data-note-editor': '' }),
      dispatchTransaction: (tr) => {
        const next = made.state.apply(tr)
        made.updateState(next)
        setState(next)
        if (tr.docChanged) latest.current.onChange(textOf(next.doc))
      },
      // Esc is the dialog's (D-574): ProseMirror would take it for itself (its own capture of Enter and Esc prevents the
      // key's default), and the dialog does not close on a key a box took. Skipping ProseMirror's handling leaves it whole.
      handleDOMEvents: { keydown: (_editor, event) => event.key === 'Escape' },
      handlePaste: (editor, event) => {
        const data = event.clipboardData
        if (data === null) return false
        if (imageFilesFrom(data.items).length > 0) return true // a screenshot: the card form's paste takes it, as today
        if (data.getData('text/html').includes('data-pm-slice')) return false // his own copy from the editor: as it was
        const text = data.getData('text/plain')
        if (text === '') return false
        editor.dispatch(editor.state.tr.replaceSelection(textSlice(text)).scrollIntoView())
        return true
      },
    })
    view.current = made
    setState(made.state)
    made.focus()
    return () => {
      made.destroy()
      view.current = null
    }
    // Mounted once: the document is the editor's from here on (`replace` is the one way to set it again).
  }, [])

  useImperativeHandle(handle, () => ({
    text: () => {
      if (view.current === null) return initial
      flushPage(view.current)
      return textOf(view.current.state.doc)
    },
    sync: () => { if (view.current !== null) flushPage(view.current) },
    replace: (text: NoteText) => {
      const editor = view.current
      if (editor === null) return
      const next = stateOf(text, () => { latest.current.onKeep() })
      editor.updateState(next)
      setState(next)
      latest.current.onChange(textOf(next.doc))
    },
  }), [initial])

  const run = (command: Command): void => {
    const editor = view.current
    if (editor === null) return
    command(editor.state, editor.dispatch)
    editor.focus()
  }
  const selection = state?.selection
  const range = state === null || selection === undefined || selection.empty ? null : { start: bodyOffset(state.doc, selection.from), end: bodyOffset(state.doc, selection.to) }
  const touched = state === null ? [] : selectedParagraphs(state)
  const pressed = (name: 'block' | 'dir', value: BlockName | Direction): boolean => touched.length > 0 && touched.every(({ node }) => node.attrs[name] === value)

  return (
    <div className={styles.editor}>
      <div ref={host} className={styles.page} data-editor-page />
      <div ref={foot} className={styles.foot}>
        <div className={styles.bar} role="toolbar" aria-label={words.blocks} data-block-bar>
          {BLOCKS.map((block) => (
            <Button key={block} variant="ghost" size="sm" aria-pressed={pressed('block', block)} onMouseDown={keep} onClick={() => { run(setBlock(block)) }} data-set-block={block}>
              {words[block]}
            </Button>
          ))}
          <span className={styles.gap} />
          {DIRECTIONS.map((dir) => (
            <Button key={dir} variant="ghost" size="sm" aria-pressed={pressed('dir', dir)} onMouseDown={keep} onClick={() => { run(setDirection(dir)) }} data-set-dir={dir}>
              {words[dir]}
            </Button>
          ))}
          <span className={styles.gap} />
          <Button variant="ghost" size="sm" aria-pressed={full} onMouseDown={keep} onClick={onFull} data-editor-full>{words.full}</Button>
        </div>
        <FormatBar marks={state === null ? [] : (textOf(state.doc).body_marks ?? [])} range={range} onApply={(change) => { run(applyChange(change)) }} />
        <p className={styles.status} role="status" data-autosave-status>{status}</p>
      </div>
    </div>
  )
}

