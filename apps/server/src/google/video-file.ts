// What a video file is, read from the file itself: how long it is, and how wide and tall its
// picture shows. Only MP4 and QuickTime files (what phones, screen recorders and editors write) say
// this where it can be read without decoding anything; for any other kind nothing is known, and a
// card shows the video as the player finds it.
import fs from 'node:fs'

export interface VideoFacts {
  seconds?: number
  width?: number
  height?: number
}

/** The most of a file's header (its "moov" box) read to find out: a header is a few hundred kilobytes, even for hours of video. */
const MOST = 64 * 1024 * 1024

/** The boxes inside a part of an MP4 file: their type, and where their insides start and end. */
function* boxes(buf: Buffer, from: number, to: number): Generator<{ type: string; start: number; end: number }> {
  let at = from
  while (at + 8 <= to) {
    let size = buf.readUInt32BE(at)
    const type = buf.toString('latin1', at + 4, at + 8)
    let head = 8
    if (size === 1) {
      if (at + 16 > to) return
      size = Number(buf.readBigUInt64BE(at + 8))
      head = 16
    } else if (size === 0) size = to - at
    if (size < head || at + size > to) return
    yield { type, start: at + head, end: at + size }
    at += size
  }
}

/** The "moov" box of a file, read from wherever it is: at the start of a file made for the web, at its end otherwise. */
function moovOf(fd: number, length: number): Buffer | null {
  const head = Buffer.alloc(16)
  let at = 0
  while (at + 8 <= length) {
    if (fs.readSync(fd, head, 0, 16, at) < 8) return null
    let size = head.readUInt32BE(0)
    const type = head.toString('latin1', 4, 8)
    let skip = 8
    if (size === 1) {
      size = Number(head.readBigUInt64BE(8))
      skip = 16
    } else if (size === 0) size = length - at
    if (size < skip) return null
    if (type === 'moov') {
      if (size > MOST) return null
      const moov = Buffer.alloc(size - skip)
      fs.readSync(fd, moov, 0, moov.length, at + skip)
      return moov
    }
    at += size
  }
  return null
}

/** Its length, and its picture's size as it is shown (a phone's portrait video is often stored on its side, with a turn to show it upright). */
export function videoFacts(file: string): VideoFacts {
  let fd: number | undefined
  try {
    fd = fs.openSync(file, 'r')
    const moov = moovOf(fd, fs.fstatSync(fd).size)
    if (!moov) return {}
    const facts: VideoFacts = {}
    for (const box of boxes(moov, 0, moov.length)) {
      if (box.type === 'mvhd') {
        const v1 = moov[box.start] === 1
        const scale = moov.readUInt32BE(box.start + (v1 ? 20 : 12))
        const duration = v1 ? Number(moov.readBigUInt64BE(box.start + 24)) : moov.readUInt32BE(box.start + 16)
        if (scale > 0) facts.seconds = Math.round((duration / scale) * 10) / 10
      }
      if (box.type !== 'trak' || facts.width) continue
      for (const inner of boxes(moov, box.start, box.end)) {
        if (inner.type !== 'tkhd') continue
        const v1 = moov[inner.start] === 1
        // After the times, the track's id and duration: the layer, group and volume, the turn (a 3×3 matrix), then the size.
        const matrix = inner.start + (v1 ? 52 : 40)
        const width = moov.readUInt32BE(matrix + 36) / 65536
        const height = moov.readUInt32BE(matrix + 40) / 65536
        // Sound has no picture.
        if (!width || !height) continue
        const a = moov.readInt32BE(matrix) / 65536
        const b = moov.readInt32BE(matrix + 4) / 65536
        const turned = Math.abs(a) < 0.5 && Math.abs(b) > 0.5
        facts.width = Math.round(turned ? height : width)
        facts.height = Math.round(turned ? width : height)
      }
    }
    return facts
  } catch {
    return {}
  } finally {
    if (fd !== undefined) fs.closeSync(fd)
  }
}

/** Whether YouTube takes a video as a Short: vertical or square, and at most three minutes long. Unknown facts say no. */
export const isShort = (facts: VideoFacts) => !!facts.width && !!facts.height && facts.height >= facts.width && facts.seconds !== undefined && facts.seconds <= 180
