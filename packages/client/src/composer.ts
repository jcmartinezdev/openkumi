// What is written in the computer's composer, as the Markdown text that is sent and as the blocks
// the composer shows: a line of text (with `code` in it), or a block of code that ``` began. The
// message itself stays plain Markdown, so the bot, the phone and the server see what they always
// did; only the composer draws the code as code while it is written.
import type { Named, Tag } from './tags'

/** A stretch of a line: plain words, `code`, or the name of someone it names, which the composer holds as one thing. */
export interface Run {
  text: string
  code?: boolean
  tag?: Named
}

/** One line of the message, or a block of code with its language ("ts", or "" when none was named). */
export type Block = { kind: 'line'; runs: Run[] } | { kind: 'code'; language: string; text: string }

/** A line that opens a block of code: ``` or ~~~ (or longer), and the language, if one is named. */
const OPENING = /^ {0,3}(`{3,}|~{3,})([^\s`]*)\s*$/

/** The language a line that opens a block of code names ("" for none), or null when the line opens none. */
export function opensCode(line: string): string | null {
  const m = OPENING.exec(line)
  return m ? m[2] : null
}

/** Whether a line closes a block of code (``` on its own). */
export const closesCode = (line: string) => /^\s*(`{3,}|~{3,})\s*$/.test(line)

/** A line's plain words and `code`, as Markdown reads code within a line. */
export function runsOf(line: string): Run[] {
  const runs: Run[] = []
  let plain = ''
  let i = 0
  const ticksAt = (at: number) => {
    let n = 0
    while (line[at + n] === '`') n++
    return n
  }
  while (i < line.length) {
    if (line[i] !== '`') {
      plain += line[i++]
      continue
    }
    // Code runs from a run of backticks to the next run of exactly as many.
    const n = ticksAt(i)
    let close = -1
    for (let k = i + n; k < line.length; ) {
      if (line[k] !== '`') {
        k++
        continue
      }
      const m = ticksAt(k)
      if (m === n) {
        close = k
        break
      }
      k += m
    }
    if (close === -1) {
      plain += line.slice(i, i + n)
      i += n
      continue
    }
    let code = line.slice(i + n, close)
    // One space either side is how code that starts or ends with a backtick is written.
    if (code.length > 2 && code.startsWith(' ') && code.endsWith(' ') && code.trim()) code = code.slice(1, -1)
    if (plain) runs.push({ text: plain })
    plain = ''
    runs.push({ text: code, code: true })
    i = close + n
  }
  if (plain) runs.push({ text: plain })
  return runs
}

/** The message's blocks: each line, with a block of code wherever ``` opens one (to its closing ```, or the end), and its tags in the lines. */
export function blocksOf(text: string, tags: Tag[] = []): Block[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const blocks: Block[] = []
  for (let i = 0; i < lines.length; ) {
    const opening = OPENING.exec(lines[i])
    if (!opening) {
      blocks.push({ kind: 'line', runs: runsOf(lines[i++]) })
      continue
    }
    const fence = opening[1]
    const closing = new RegExp(`^ {0,3}${fence[0]}{${fence.length},}\\s*$`)
    let end = i + 1
    while (end < lines.length && !closing.test(lines[end])) end++
    blocks.push({ kind: 'code', language: opening[2], text: lines.slice(i + 1, end).join('\n') })
    i = end + 1
  }
  return tags.length ? withTags(blocks, tags) : blocks
}

/** Blocks with each tag a run of its own, cut out of the plain words it is in. */
function withTags(blocks: Block[], tags: Tag[]): Block[] {
  const { at } = layoutOf(blocks)
  return blocks.map((block, b) => {
    if (block.kind === 'code') return block
    const runs: Run[] = []
    let place = 0
    for (const run of block.runs) {
      const start = at[b][place]
      place += run.text.length
      let done = 0
      for (const { from, to, named } of run.code ? [] : tags) {
        if (from < start + done || to > start + run.text.length || run.text[from - start] !== '@') continue
        runs.push({ text: run.text.slice(done, from - start) }, { text: `@${named.label}`, tag: named })
        done = to - start
      }
      runs.push(done ? { text: run.text.slice(done) } : run)
    }
    return { kind: 'line', runs: runs.filter((r) => r.text) }
  })
}

/** Backticks around code that has `n` of its own in a row: one more than that. */
const ticks = (text: string, least: number, atLineStart = false) => {
  let most = least
  for (const run of text.matchAll(atLineStart ? /^\s*`+/gm : /`+/g)) most = Math.max(most, run[0].trim().length + 1)
  return '`'.repeat(most)
}

/**
 * The message as Markdown, and where each block stands in it: for each block, the position in the
 * text of each place in its content (`at[i]` is where the place before its i-th character is), so a
 * cursor in the composer can be found in the text and back; the whole of it (`spans`, a block of
 * code with its fences); and where its tags are, each of which is one character of the content.
 */
export function layoutOf(blocks: Block[]): { text: string; at: number[][]; spans: [number, number][]; tags: Tag[] } {
  let text = ''
  const tags: Tag[] = []
  const at: number[][] = []
  const spans: [number, number][] = []
  blocks.forEach((block, b) => {
    if (b > 0) text += '\n'
    const from = text.length
    const places: number[] = []
    if (block.kind === 'code') {
      const fence = ticks(block.text, 3, true)
      text += `${fence}${block.language}\n`
      for (let i = 0; i <= block.text.length; i++) places.push(text.length + i)
      // An empty block keeps its empty line, for words to go into (spoken ones, say).
      text += `${block.text}\n${fence}`
    } else {
      for (const run of block.runs) {
        if (!run.text) continue
        if (run.tag) {
          places.push(text.length)
          tags.push({ from: text.length, to: text.length + run.text.length, named: run.tag })
          text += run.text
          continue
        }
        if (!run.code) {
          for (let i = 0; i < run.text.length; i++) places.push(text.length + i)
          text += run.text
          continue
        }
        const fence = ticks(run.text, 1)
        const pad = run.text.startsWith('`') || run.text.endsWith('`') || (run.text.length > 1 && run.text.startsWith(' ') && run.text.endsWith(' ') && !!run.text.trim()) ? ' ' : ''
        const from = text.length + fence.length + pad.length
        for (let i = 0; i < run.text.length; i++) places.push(from + i)
        text += `${fence}${pad}${run.text}${pad}${fence}`
      }
      places.push(text.length)
    }
    at.push(places)
    spans.push([from, text.length])
  })
  return { text, at, spans, tags }
}

/** The message as Markdown. */
export const textOf = (blocks: Block[]) => layoutOf(blocks).text
