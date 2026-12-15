// Reading inside a ZIP file without unpacking it: the names in it, and one small file of it. Word,
// Excel and PowerPoint files are ZIPs too, with a few lines in them saying how many pages, sheets or
// slides they have. Only what a ZIP's own list says is read, and nothing larger than asked for is
// unpacked, so a file made to fill the disk when unpacked costs nothing here.
import fs from 'node:fs'
import zlib from 'node:zlib'

export interface ZipEntry {
  name: string
  /** Its size once unpacked. */
  size: number
  /** How it is packed (0: as it is, 8: deflated) and where its record starts. */
  method: number
  packed: number
  at: number
}

/** The end record's signature, and the most a comment after it may add. */
const END = 0x06054b50
const MOST_TAIL = 22 + 0xffff
/** The largest list read: one of a ZIP of some hundred thousand files. A larger one is not read at all. */
const MOST_LIST = 16 * 1024 * 1024

/** What a ZIP file holds, by its own list. Null for a file that is no ZIP, or one too large for a plain list (ZIP64). */
export function zipEntries(file: string): ZipEntry[] | null {
  const fd = fs.openSync(file, 'r')
  try {
    const size = fs.fstatSync(fd).size
    const tailSize = Math.min(size, MOST_TAIL)
    const tail = Buffer.alloc(tailSize)
    fs.readSync(fd, tail, 0, tailSize, size - tailSize)
    let end = -1
    for (let i = tailSize - 22; i >= 0; i--) {
      if (tail.readUInt32LE(i) === END) {
        end = i
        break
      }
    }
    if (end < 0) return null
    const count = tail.readUInt16LE(end + 10)
    const listSize = tail.readUInt32LE(end + 12)
    const listAt = tail.readUInt32LE(end + 16)
    if (count === 0xffff || listAt === 0xffffffff || listAt + listSize > size || listSize > MOST_LIST) return null
    const list = Buffer.alloc(listSize)
    fs.readSync(fd, list, 0, listSize, listAt)
    const entries: ZipEntry[] = []
    let p = 0
    for (let n = 0; n < count && p + 46 <= list.length; n++) {
      if (list.readUInt32LE(p) !== 0x02014b50) return null
      const method = list.readUInt16LE(p + 10)
      const packed = list.readUInt32LE(p + 20)
      const unpacked = list.readUInt32LE(p + 24)
      const nameLength = list.readUInt16LE(p + 28)
      const extra = list.readUInt16LE(p + 30)
      const comment = list.readUInt16LE(p + 32)
      const at = list.readUInt32LE(p + 42)
      if (p + 46 + nameLength + extra + comment > list.length) return null
      entries.push({ name: list.toString('utf8', p + 46, p + 46 + nameLength), size: unpacked, method, packed, at })
      p += 46 + nameLength + extra + comment
    }
    // A list that says it has more than it holds is no list to go by.
    return entries.length === count ? entries : null
  } catch {
    return null
  } finally {
    fs.closeSync(fd)
  }
}

/** One file inside a ZIP, as text, if it is there and no larger than `most` bytes unpacked. */
export function zipText(file: string, name: string, most = 256 * 1024): string | null {
  const entry = zipEntries(file)?.find((e) => e.name === name)
  if (!entry || entry.size > most || entry.packed > most * 20) return null
  const fd = fs.openSync(file, 'r')
  try {
    const head = Buffer.alloc(30)
    fs.readSync(fd, head, 0, 30, entry.at)
    if (head.readUInt32LE(0) !== 0x04034b50) return null
    const start = entry.at + 30 + head.readUInt16LE(26) + head.readUInt16LE(28)
    const data = Buffer.alloc(entry.packed)
    fs.readSync(fd, data, 0, entry.packed, start)
    if (entry.method === 0) return data.toString('utf8')
    if (entry.method !== 8) return null
    return zlib.inflateRawSync(data, { maxOutputLength: most }).toString('utf8')
  } catch {
    return null
  } finally {
    fs.closeSync(fd)
  }
}
