// A shared millisecond timeline for subtitles, including those timed from synthesized speech.
export interface Cue { start: number; end: number; text: string }

export function timed(cues: Cue[], offset = 0): Cue[] {
  if (!Array.isArray(cues) || !cues.length || cues.length > 5000) throw new Error('Give 1 to 5000 timed captions.')
  const result: Cue[] = []
  let previous = 0
  for (const cue of cues) {
    if (!cue || !Number.isFinite(cue.start) || !Number.isFinite(cue.end) || typeof cue.text !== 'string') throw new Error('Each caption needs start and end in seconds and text.')
    const start = Math.round((cue.start + offset) * 1000)
    const end = Math.round((cue.end + offset) * 1000)
    const text = cue.text.trim().replace(/\r\n?/g, '\n').replace(/\n\s*\n/g, '\n')
    if (!text || text.length > 2000 || start < previous || end <= start || end >= 360_000_000) throw new Error('Use nonempty captions in time order with no overlaps, from 0 to 99:59:59.999 after the offset.')
    result.push({ start: start / 1000, end: end / 1000, text })
    previous = end
  }
  return result
}

function seconds(value: string) {
  const match = /^(?:(\d{1,2}):)?([0-5]\d):([0-5]\d)[.,](\d{3})$/.exec(value)
  if (!match) throw new Error(`Invalid subtitle time ${value}. Use HH:MM:SS.mmm.`)
  return Number(match[1] ?? 0) * 3600 + Number(match[2]) * 60 + Number(match[3]) + Number(match[4]) / 1000
}

export function parseCaptions(content: string): Cue[] {
  const blocks = content.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim().split(/\n[ \t]*\n+/)
  const vtt = /^WEBVTT(?:\s|$)/.test(blocks[0])
  if (vtt) blocks.shift()
  return blocks.filter((b) => !/^(?:NOTE|STYLE|REGION)(?:\s|$)/.test(b)).map((block) => {
    const lines = block.split('\n')
    if (!lines[0].includes('-->')) lines.shift()
    const match = /^(\S+)\s+-->\s+(\S+)/.exec(lines.shift()?.trim() ?? '')
    if (!match) throw new Error('Expected SRT or WebVTT with a blank line between captions.')
    const raw = lines.join('\n')
    const text = vtt ? raw.replace(/<[^>]*>/g, '').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&') : raw
    return { start: seconds(match[1]), end: seconds(match[2]), text }
  })
}

export function subtitles(cues: Cue[], vtt: boolean): string {
  const time = (s: number) => {
    const ms = Math.round(s * 1000)
    const pad = (n: number) => String(Math.floor(n)).padStart(2, '0')
    return `${pad(ms / 3600000)}:${pad(ms / 60000 % 60)}:${pad(ms / 1000 % 60)}${vtt ? '.' : ','}${String(ms % 1000).padStart(3, '0')}`
  }
  return (vtt ? 'WEBVTT\n\n' : '') + cues.map(({ start, end, text }, i) => {
    const plain = vtt ? text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;') : text
    return `${vtt ? '' : `${i + 1}\n`}${time(start)} --> ${time(end)}\n${plain}\n`
  }).join('\n')
}
