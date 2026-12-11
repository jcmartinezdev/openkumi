// What every app does to a reply before handing it to its Markdown reader.

/**
 * Formulas set on lines of their own ($$ … $$ or \[ … \]) become ```math blocks, so that each app
 * can draw them where it draws code blocks. Code blocks themselves are left alone, and so is a
 * formula that is still being written (it is turned once its end arrives).
 */
export function fenceMath(text: string): string {
  if (!text.includes('$$') && !text.includes('\\[')) return text
  const lines = text.split('\n')
  const out: string[] = []
  let fence: string | null = null
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1]
    if (fence) {
      if (marker && marker[0] === fence[0] && marker.length >= fence.length) fence = null
      out.push(line)
      continue
    }
    if (marker) {
      fence = marker
      out.push(line)
      continue
    }
    const trimmed = line.trim()
    // $$ x $$ (or \[ x \]) on one line.
    const single = /^\$\$(.+)\$\$$/.exec(trimmed) ?? /^\\\[(.+)\\\]$/.exec(trimmed)
    if (single) {
      out.push('```math', single[1].trim(), '```')
      continue
    }
    const close = trimmed.startsWith('$$') ? '$$' : trimmed.startsWith('\\[') ? '\\]' : null
    const end = close ? lines.findIndex((l, j) => j > i && l.trim().endsWith(close)) : -1
    if (!close || end === -1) {
      out.push(line)
      continue
    }
    const body = [trimmed.slice(2), ...lines.slice(i + 1, end), lines[end].trim().slice(0, -2)].map((l) => l.trim()).filter(Boolean)
    out.push('```math', ...body, '```')
    i = end
  }
  return out.join('\n')
}

/**
 * The file in the bot's workspace that a link in a reply points at ("files/report.html", or the
 * same written as a whole path on the computer), or null for a link to anywhere else.
 */
export function workspaceLink(href: string): string | null {
  let link = href.trim()
  try {
    link = decodeURI(link)
  } catch {
    // Left as it is.
  }
  link = link.replace(/^file:\/\//i, '').split(/[?#]/)[0]
  if (!link || /^[a-z][a-z0-9+.-]*:/i.test(link) || link.startsWith('//')) return null
  // A whole path into the bot's folder, as Codex and Claude Code sometimes write them.
  const inside = /\/workspace\/(.+)$/.exec(link)
  const path = (inside ? inside[1] : link).replace(/^(\.\/|\/)+/, '')
  return path && !path.split('/').includes('..') ? path : null
}

/**
 * Where Markdown keeps what is written as it is: blocks of code and `code` within a line, and, with
 * `addresses`, where a link goes (a link's address, <…>, a bare web address). A name written there
 * is not a mention, and HTML there is not HTML. Each range is [from, to) in the text.
 */
export function literalRanges(text: string, addresses = false): [number, number][] {
  const ranges: [number, number][] = []
  // Blocks of code: from an opening fence to its closing one (or the end), and lines indented by
  // four spaces (or a tab) where no paragraph goes on: after an empty line, a heading or a block of code.
  let at = 0
  let fence: { mark: string; from: number } | null = null
  let indented: number | null = null
  let blank = true
  for (const line of text.split('\n')) {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1]
    const end = at + line.length
    if (fence) {
      if (marker && marker[0] === fence.mark[0] && marker.length >= fence.mark.length && !line.slice(line.indexOf(marker) + marker.length).trim()) {
        ranges.push([fence.from, end])
        fence = null
        blank = true
        at = end + 1
        continue
      }
    } else if (line.trim() && /^( {4}| {0,3}\t)/.test(line) && (blank || indented !== null)) indented ??= at
    else if (line.trim()) {
      if (indented !== null) ranges.push([indented, at])
      indented = null
      if (marker) fence = { mark: marker, from: at }
    }
    blank = !line.trim() || /^ {0,3}#{1,6}(\s|$)/.test(line)
    at = end + 1
  }
  if (fence) ranges.push([fence.from, text.length])
  if (indented !== null) ranges.push([indented, text.length])
  const inBlock = (i: number) => ranges.some(([from, to]) => i >= from && i < to)
  // `code` within a line: a run of backticks to the next run of as many.
  for (let i = 0; i < text.length; ) {
    if (text[i] !== '`' || inBlock(i)) {
      i++
      continue
    }
    let n = 0
    while (text[i + n] === '`') n++
    const runs = /`+/g
    runs.lastIndex = i + n
    let found = runs.exec(text)
    while (found && found[0].length !== n) found = runs.exec(text)
    if (!found || inBlock(found.index)) {
      i += n
      continue
    }
    ranges.push([i, found.index + n])
    i = found.index + n
  }
  if (addresses) for (const m of text.matchAll(/\]\([^)\s]*\)?|<[a-z][a-z0-9+.-]*:[^>\s]*>?|<[^\s<>@]+@[^\s<>]+>|\b(?:https?:\/\/|www\.)[^\s<>()]+/gi)) ranges.push([m.index, m.index + m[0].length])
  return ranges
}

/** Whether a place in the text is inside one of these ranges. */
export const within = (ranges: [number, number][], at: number) => ranges.some(([from, to]) => at >= from && at < to)
