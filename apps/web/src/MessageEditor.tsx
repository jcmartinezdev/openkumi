// Where a message is written on the computer: lines of text, `code` within a line, and blocks of code
// that ``` begins, drawn as code while they are written (in colour, Tab to indent, Enter for a new
// line in them). What it holds is the Markdown text of the message (@openkumi/client/composer), which
// is what is sent and what the conversation keeps as its draft; the blocks are only how it is shown.
// In a channel it also holds the people and bots the message names (@openkumi/client/tags), each
// drawn as one thing: its face and name, that the cursor steps over and Backspace takes out whole.
import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef } from 'react'
import { Extension, type JSONContent, Node as Kind, mergeAttributes } from '@tiptap/core'
import Code from '@tiptap/extension-code'
import CodeBlock from '@tiptap/extension-code-block'
import Document from '@tiptap/extension-document'
import Paragraph from '@tiptap/extension-paragraph'
import Text from '@tiptap/extension-text'
import { Placeholder, UndoRedo } from '@tiptap/extensions'
import { splitBlock } from '@tiptap/pm/commands'
import { Fragment, type Node, type Schema, Slice } from '@tiptap/pm/model'
import { EditorState, Plugin, PluginKey, Selection, TextSelection } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { EditorContent, useEditor } from '@tiptap/react'
import { type Block, blocksOf, closesCode, layoutOf, opensCode } from '@openkumi/client/composer'
import { highlightRuns, languageName } from '@openkumi/client/highlight'
import { literalRanges, within } from '@openkumi/client/markdown'
import { type Draft, type Named, type Tag, namesIn, namingAt } from '@openkumi/client/tags'
import { UNDECIDED, drawMascot } from '@openkumi/client/mascot'
import { personMark } from './Switcher'

export interface EditorHandle {
  focus(): void
  /** Where the cursor or the selection is, as places in the text. */
  selection(): { start: number; end: number }
  /** Puts the cursor at a place in the text, and keeps it in view. */
  place(at: number): void
  /** Changes the message as writing in it would, to be undone like it, and puts the cursor at a place in it. */
  edit(draft: Draft, at: number): void
}

interface Props {
  /** The message, as Markdown text. */
  value: string
  /** Who it names, and where. */
  tags?: Tag[]
  onChange(value: string, tags: Tag[]): void
  /** Who can be named: a whole name written after an @ becomes a tag. */
  named?: Named[]
  /** Where the cursor is, as a place in the text; null while words are selected. */
  onCaret?(at: number | null): void
  /** Enter (or ⌘/Ctrl+Enter) asks for the message to go. */
  onSubmit(): void
  /** Files pasted in (a screenshot, a file copied in Finder). Without it, only text is pasted. */
  onFiles?(files: FileList): void
  /** A key before the composer acts on it (Escape, a menu's arrows): true when it was taken care of. */
  onKey?(event: KeyboardEvent): boolean
  /** Enter sends; with Shift it makes a new line. Off, Enter makes a new line and ⌘/Ctrl+Enter sends. */
  enterSends: boolean
  placeholder: string
  label: string
  readOnly?: boolean
}

/** Code is drawn as code: monospace, with its language named, and not spell-checked. */
const CodeBlockShown = CodeBlock.extend({
  renderHTML({ node, HTMLAttributes }) {
    const language = (node.attrs.language as string | null) ?? ''
    return ['pre', mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, { spellcheck: 'false', 'data-language': languageName(language) || null }), ['code', {}, 0]]
  },
}).configure({ enableTabIndentation: true, tabSize: 2, languageClassPrefix: null, HTMLAttributes: { class: 'composer-code' } })

/** The face on a tag, as BotHead and Avatar draw them, for the editor's own page. */
let faces = 0
function faceOf({ mention, bot }: Named): HTMLElement {
  const face = document.createElement('span')
  face.setAttribute('aria-hidden', 'true')
  if (mention.kind === 'person') {
    const { letter, background } = personMark(mention.person)
    face.className = 'avatar'
    face.style.background = background
    face.textContent = letter
    return face
  }
  const { viewBox, body } = drawMascot(bot?.look ?? UNDECIDED, '', { crop: 'head', id: `tag${++faces}`, bare: true })
  face.className = 'avatar head'
  face.innerHTML = `<svg class="mascot" viewBox="${viewBox}">${body}</svg>`
  return face
}

/** Someone the message names. As text it is still "@Chef"; its look says whether naming them does anything. */
const TagShown = Kind.create({
  name: 'tag',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: false,
  addAttributes: () => ({ named: { default: null } }),
  renderText: ({ node }) => `@${(node.attrs.named as Named).label}`,
  renderHTML: ({ node }) => ['span', {}, `@${(node.attrs.named as Named).label}`],
  addNodeView: () => ({ node }) => {
    const named = node.attrs.named as Named
    const dom = document.createElement('span')
    dom.className = `composer-tag ${named.off ? 'off' : ''}`
    dom.contentEditable = 'false'
    // The face stands for the @, which is still read out.
    const at = document.createElement('span')
    at.className = 'at'
    at.textContent = '@'
    dom.append(faceOf(named), at, named.label)
    return { dom }
  },
  addKeyboardShortcuts() {
    const take = (side: 'nodeBefore' | 'nodeAfter') => () => {
      const { state, view } = this.editor
      const { $from, empty, from } = state.selection
      if (!empty || $from[side]?.type.name !== 'tag') return false
      view.dispatch((side === 'nodeBefore' ? state.tr.delete(from - 1, from) : state.tr.delete(from, from + 1)).scrollIntoView())
      return true
    }
    return { Backspace: take('nodeBefore'), Delete: take('nodeAfter') }
  },
})

/** Makes tags of the whole names written after an @, but for the one still being written: it may go on to a longer name, and the @ menu is open for it. */
const tagsWritten = (who: () => Named[]) =>
  Extension.create({
    name: 'tagsWritten',
    addProseMirrorPlugins: () => [
      new Plugin({
        appendTransaction(changes, _, state) {
          const named = who()
          if (!named.length || !changes.some((c) => c.docChanged || c.selectionSet)) return null
          const { $from, empty } = state.selection
          const { tr } = state
          state.doc.forEach((block, offset) => {
            if (block.type.name === 'codeBlock' || !block.textContent.includes('@')) return
            // A tag is one character here, as it is in the block's content.
            const text = block.textBetween(0, block.content.size, undefined, '\ufffc')
            const names = namesIn(text, named)
            if (!names.length) return
            const literal = literalRanges(text, true)
            const writing = empty && $from.parent === block ? namingAt(text, named, $from.parentOffset) : null
            for (const { from, to, named: one } of names) {
              const at = offset + 1 + from
              if (writing === from || within(literal, from) || state.doc.rangeHasMark(at, at + 1, state.schema.marks.code)) continue
              tr.replaceWith(tr.mapping.map(at), tr.mapping.map(offset + 1 + to), state.schema.nodes.tag.create({ named: one }))
            }
          })
          return tr.docChanged ? tr : null
        },
      }),
    ],
  })

/** Code coloured as it is in replies, kept for the blocks that have not changed. */
const colours = new PluginKey<DecorationSet>('code colours')
const coloured = new Map<string, { from: number; to: number; kind: string }[]>()
function colour(doc: Node): DecorationSet {
  const marks: Decoration[] = []
  doc.forEach((node, offset) => {
    // Very long code stays plain: colouring it again at every key would hold up the typing.
    if (node.type.name !== 'codeBlock' || !node.textContent || node.textContent.length > 20_000) return
    const language = (node.attrs.language as string | null) ?? ''
    const key = `${language}\n${node.textContent}`
    let runs = coloured.get(key)
    if (!runs) {
      runs = []
      let at = 0
      for (const run of highlightRuns(node.textContent, language) ?? []) {
        if (run.kind) runs.push({ from: at, to: at + run.text.length, kind: run.kind })
        at += run.text.length
      }
      if (coloured.size > 200) coloured.clear()
      coloured.set(key, runs)
    }
    for (const run of runs) marks.push(Decoration.inline(offset + 1 + run.from, offset + 1 + run.to, { class: `hljs-${run.kind}` }))
  })
  return DecorationSet.create(doc, marks)
}
const CodeColours = Extension.create({
  name: 'codeColours',
  addProseMirrorPlugins: () => [
    new Plugin({
      key: colours,
      state: {
        init: (_, state) => colour(state.doc),
        apply: (tr, old) => (tr.docChanged ? colour(tr.doc) : old),
      },
      props: { decorations: (state) => colours.getState(state) },
    }),
  ],
})

/** The composer's content for the message's blocks (`docOf` once there is a schema). */
const jsonOf = (blocks: Block[]): JSONContent => ({
  type: 'doc',
  content: blocks.map((block) =>
    block.kind === 'code'
      ? { type: 'codeBlock', attrs: { language: block.language || null }, content: block.text ? [{ type: 'text', text: block.text }] : [] }
      : { type: 'paragraph', content: block.runs.filter((r) => r.text).map((r) => (r.tag ? { type: 'tag', attrs: { named: r.tag } } : { type: 'text', text: r.text, ...(r.code ? { marks: [{ type: 'code' }] } : {}) })) },
  ),
})

const docOf = (schema: Schema, blocks: Block[]): Node => schema.nodeFromJSON(jsonOf(blocks))

/** The message's blocks, from the composer's content (or a part of it). */
function blocksIn(nodes: Fragment): Block[] {
  const blocks: Block[] = []
  nodes.forEach((node) => {
    if (node.type.name === 'codeBlock') return void blocks.push({ kind: 'code', language: (node.attrs.language as string | null) ?? '', text: node.textContent })
    const runs: Block & { kind: 'line' } = { kind: 'line', runs: [] }
    node.forEach((child) => {
      const tag = child.type.name === 'tag' ? (child.attrs.named as Named) : undefined
      runs.runs.push(tag ? { text: `@${tag.label}`, tag } : { text: child.text ?? '', code: child.marks.some((m) => m.type.name === 'code') })
    })
    blocks.push(runs)
  })
  return blocks
}

/** The places in the text each block's content takes, by where the block starts in the composer. */
function placesOf(doc: Node) {
  const starts: number[] = []
  doc.forEach((_, offset) => void starts.push(offset + 1))
  return { ...layoutOf(blocksIn(doc.content)), starts }
}

/**
 * A place in the text, for a position in the composer: the start of a selection, or (`end`) its end,
 * which stays before the ` that closes code it ends in. Between blocks, the edge of the next one.
 */
function textAt(doc: Node, pos: number, end = false): number {
  const { at, spans, starts } = placesOf(doc)
  const $pos = doc.resolve(pos)
  if ($pos.depth === 0) return $pos.index() < spans.length ? spans[$pos.index()][0] : spans[spans.length - 1][1]
  const places = at[$pos.index(0)]
  const i = Math.min(places.length - 1, $pos.parentOffset)
  const tag = $pos.nodeBefore?.type.name === 'tag' ? ($pos.nodeBefore.attrs.named as Named) : null
  return end && i > 0 ? places[i - 1] + (tag ? tag.label.length + 1 : 1) : places[i]
}

/**
 * Where a selection is in the text. One that runs into or out of a block of code from outside it
 * takes the whole block, fences and all, so words spoken over it leave no fence behind.
 */
function selectionIn(doc: Node, from: number, to: number): { start: number; end: number } {
  const start = textAt(doc, from)
  if (from === to) return { start, end: start }
  const { spans } = placesOf(doc)
  const [$from, $to] = [doc.resolve(from), doc.resolve(to)]
  const across = !$from.sameParent($to)
  const whole = ($at: typeof $from, edge: number) => across && $at.depth > 0 && $at.parent.type.name === 'codeBlock' && $at.parentOffset === edge
  // So does `code` within a line, selected from its edge along with words beside it.
  const code = (node: Node | null | undefined) => !!node?.marks.some((m) => m.type.name === 'code')
  let words = false
  doc.nodesBetween(from, to, (node) => void (node.isText && !code(node) && (words = true)))
  const codeFrom = words && code($from.nodeAfter) && !code($from.nodeBefore)
  const codeTo = words && code($to.nodeBefore) && !code($to.nodeAfter)
  return {
    start: whole($from, 0) ? spans[$from.index(0)][0] : codeFrom ? ($from.parentOffset > 0 ? textAt(doc, from, true) : spans[$from.index(0)][0]) : start,
    end: whole($to, $to.parent.content.size) ? spans[$to.index(0)][1] : codeTo ? textAt(doc, to) : textAt(doc, to, true),
  }
}

/** A position in the composer, for a place in the text. */
function posAt(doc: Node, place: number): number {
  const { at, starts } = placesOf(doc)
  for (let b = 0; b < at.length; b++) {
    const places = at[b]
    if (place > places[places.length - 1] && b < at.length - 1) continue
    let i = 0
    while (i + 1 < places.length && places[i + 1] <= place) i++
    return starts[b] + i
  }
  return doc.content.size
}

/** Text put in where the cursor is: as it is inside code, else read into lines and blocks of code. */
function paste(view: EditorView, raw: string) {
  const text = raw.replace(/\r\n?/g, '\n')
  const { state } = view
  const { $from, $to } = state.selection
  if ($from.parent.type.name === 'codeBlock' && $from.sameParent($to)) return view.dispatch(state.tr.insertText(text).scrollIntoView())
  const blocks = blocksOf(text)
  const only = blocks[0]
  if (blocks.length === 1 && only.kind === 'line' && !only.runs.some((r) => r.code)) return view.dispatch(state.tr.insertText(text).scrollIntoView())
  // Pasted code ends with its block: a line follows it, which is where the cursor goes, and what was
  // after the cursor goes on it.
  const nodes = blocks.at(-1)?.kind === 'code' ? docOf(state.schema, [...blocks, { kind: 'line', runs: [] }]).content : docOf(state.schema, blocks).content
  // Lines join the line they are pasted into at either end; a block of code stands on its own.
  const open = (node: Node | null) => (node?.type.name === 'paragraph' ? 1 : 0)
  view.dispatch(state.tr.replaceSelection(new Slice(nodes, open(nodes.firstChild), open(nodes.lastChild))).scrollIntoView())
}

/** Enter in the composer: a block of code begun or left, a new line, or the message sent. */
function enter(view: EditorView, event: KeyboardEvent, props: Props): boolean {
  const { state } = view
  const { $from, empty } = state.selection
  if (event.metaKey || event.ctrlKey) return props.onSubmit(), true
  // Touch keyboards have no Shift+Enter, so there Enter makes a new line and the button sends.
  const sends = matchMedia('(hover: hover) and (pointer: fine)').matches && props.enterSends && !event.shiftKey
  // While words are spoken in, Enter can only send (once they are in).
  if (!view.editable) return sends && props.onSubmit(), true
  const block = $from.parent
  if (block.type.name === 'codeBlock') {
    const text = block.textContent
    const lineStart = text.lastIndexOf('\n', $from.parentOffset - 1) + 1
    // ``` typed on the last line of a block closes it: the next line is text again.
    if (empty && $from.parentOffset === text.length && closesCode(text.slice(lineStart))) {
      const start = $from.start()
      const after = $from.after()
      const { paragraph } = state.schema.nodes
      if (lineStart === 0) {
        const tr = state.tr.replaceWith($from.before(), after, paragraph.create())
        return view.dispatch(tr.setSelection(TextSelection.create(tr.doc, $from.before() + 1)).scrollIntoView()), true
      }
      const tr = state.tr.delete(start + lineStart - 1, start + text.length)
      const at = tr.mapping.map(after)
      tr.insert(at, paragraph.create())
      return view.dispatch(tr.setSelection(TextSelection.create(tr.doc, at + 1)).scrollIntoView()), true
    }
    // Shift+Enter is a new line in code too; Enter's own handling leaves the block after two empty lines.
    if (event.shiftKey) return view.dispatch(state.tr.insertText('\n').scrollIntoView()), true
    return false
  }
  // ``` (and a language) alone on a line begins a block of code.
  const language = empty && $from.parentOffset === block.content.size ? opensCode(block.textContent) : null
  if (language !== null && !block.content.content.some((n) => n.marks.length || !n.isText)) {
    const tr = state.tr.replaceWith($from.before(), $from.after(), state.schema.nodes.codeBlock.create({ language: language || null }))
    return view.dispatch(tr.setSelection(TextSelection.create(tr.doc, $from.before() + 1)).scrollIntoView()), true
  }
  if (sends) return props.onSubmit(), true
  return splitBlock(state, view.dispatch)
}

export const MessageEditor = forwardRef<EditorHandle, Props>(function MessageEditor(props, ref) {
  // The latest props, for the editor's handlers, which are set up once.
  const now = useRef(props)
  now.current = props
  /** The text the composer last said it holds, to tell its own changes from those made outside it. */
  const told = useRef(props.value)
  const caret = (state: EditorState) => now.current.onCaret?.(state.selection.empty ? textAt(state.doc, state.selection.from) : null)

  const editor = useEditor({
    extensions: [
      Document,
      Paragraph,
      Text,
      Code,
      CodeBlockShown,
      CodeColours,
      TagShown,
      tagsWritten(() => now.current.named ?? []),
      UndoRedo,
      Placeholder.configure({ placeholder: () => now.current.placeholder, showOnlyWhenEditable: false }),
    ],
    content: jsonOf(blocksOf(props.value, props.tags)),
    editable: !props.readOnly,
    // The composer's own clipboard text is the message's Markdown (below).
    enableCoreExtensions: { clipboardTextSerializer: false },
    editorProps: {
      // It keeps the keyboard while it cannot be typed in (words are being spoken in), so Escape and Enter still reach it.
      attributes: () => ({ class: 'composer-input', role: 'textbox', 'aria-multiline': 'true', 'aria-label': now.current.label, tabindex: '0' }),
      // Keys are seen here, before the editor's own handling, which does not run while it cannot be typed in.
      handleDOMEvents: {
        keydown: (view, event) => {
          const taken = now.current.onKey?.(event) || (event.key === 'Enter' && !event.isComposing && enter(view, event, now.current))
          if (taken) event.preventDefault()
          return taken
        },
      },
      handlePaste: (view, event) => {
        const data = event.clipboardData
        if (!data) return false
        // Files pasted are attached. What also comes as both text and markup, as cells copied
        // from a spreadsheet do with a picture of themselves, is pasted as the text.
        const { onFiles } = now.current
        if (onFiles && data.files.length && !(data.types.includes('text/plain') && data.types.includes('text/html'))) {
          onFiles(data.files)
          return true
        }
        const text = data.getData('text/plain')
        if (!text) return false
        paste(view, text)
        return true
      },
      // Files dropped are the conversation's to take (Chat), not text for the composer.
      handleDrop: (_, event) => !!event.dataTransfer?.files.length,
      clipboardTextSerializer: (slice) => {
        const only = slice.content.childCount === 1 ? slice.content.firstChild : null
        // Part of one block of code is copied as the code it is.
        if (only?.type.name === 'codeBlock' && slice.openStart > 0) return only.textContent
        return layoutOf(blocksIn(slice.content)).text
      },
    },
    // A draft taken up again goes on where it ends.
    onMount: ({ editor }) => void editor.view.dispatch(editor.state.tr.setSelection(Selection.atEnd(editor.state.doc)).setMeta('addToHistory', false)),
    onUpdate: ({ editor }) => {
      // A tag takes one place here: put in for an @ and a letter, it leaves the cursor at the same one, which is another in the text.
      caret(editor.state)
      const { text, tags } = placesOf(editor.state.doc)
      if (text === told.current && !tags.length) return
      told.current = text
      now.current.onChange(text, tags)
    },
    onSelectionUpdate: ({ editor }) => caret(editor.state),
  })

  // Text changed outside the composer (sent, spoken into, another conversation's draft): shown anew,
  // with nothing to undo back into what was there.
  useLayoutEffect(() => {
    if (!editor || props.value === told.current) return
    told.current = props.value
    const { text, tags } = reset(editor.view, props.value, props.tags)
    if (text !== props.value) {
      told.current = text
      now.current.onChange(text, tags)
    }
    caret(editor.state)
  }, [editor, props.value])

  useEffect(() => {
    if (editor && editor.isEditable === !!props.readOnly) editor.setEditable(!props.readOnly, false)
  }, [editor, props.readOnly])
  // A new placeholder or name is drawn at once, not with the next key pressed.
  useEffect(() => {
    if (editor && !editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta('addToHistory', false))
  }, [editor, props.placeholder, props.label])

  useImperativeHandle(ref, () => ({
    // At once, as a text field is: the editor's own focus waits a frame, and would take the keyboard back from whatever had it by then.
    focus: () => {
      try {
        if (editor && !editor.isDestroyed) editor.view.focus()
      } catch {
        // Not on the page yet.
      }
    },
    selection: () => {
      if (!editor) return { start: props.value.length, end: props.value.length }
      const { from, to } = editor.state.selection
      return selectionIn(editor.state.doc, from, to)
    },
    place: (at) => {
      if (!editor) return
      const { state } = editor.view
      editor.view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, posAt(state.doc, at))).scrollIntoView())
    },
    edit: ({ text, tags }, at) => {
      if (!editor) return
      const { state } = editor.view
      const tr = state.tr.replaceWith(0, state.doc.content.size, docOf(state.schema, blocksOf(text, tags)).content)
      editor.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, posAt(tr.doc, at))).scrollIntoView())
    },
  }), [editor, props.value])

  return <EditorContent editor={editor} className="composer-editor" />
})

/** Shows a message's text in the composer, as if it had just been opened, and gives it as the composer holds it. */
function reset(view: EditorView, value: string, tags?: Tag[]): { text: string; tags: Tag[] } {
  const doc = docOf(view.state.schema, blocksOf(value, tags))
  view.updateState(EditorState.create({ schema: view.state.schema, doc, plugins: view.state.plugins, selection: Selection.atEnd(doc) }))
  return placesOf(doc)
}
