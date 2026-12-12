// Video Studio downloads pinned tools on first use. Both renderers share the same
// Chrome Headless Shell. Each voice and the speech engine are cached independently.
// A download is verified before extraction, and installed by an atomic rename.
import { execFile } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import zlib from 'node:zlib'
import type { VideoBackend } from '@openkumi/shared'
import { TOOLS } from '../config.ts'
import { problem } from './sandbox.ts'

export type Kit = 'ffmpeg' | VideoBackend
export const videoBackends = () => (['remotion', 'hyperframes'] as const).filter((kit) => !kitProblem(kit))

const FFMPEG_SITE = 'https://ffmpeg.martin-riedl.de/download/'
const FFMPEG_VERSION = '9.1'
/** Each kind of computer's build of ffmpeg 9.1, and the SHA-256 of each of its two downloads, as its site publishes them. */
const FFMPEG: Record<string, { at: string; ffmpeg: string; ffprobe: string }> = {
  'darwin-arm64': { at: 'macos/arm64/1795207104_9.1', ffmpeg: '1f66e9a690a7f1c9e60b012379f8869c11818d1797f45b21dbb2f2564ba61ae1', ffprobe: '6ef2df5f575042923a28537ab37adf936f28bf3e7b85de23a1447ed447ec1dbd' },
  'linux-x64': { at: 'linux/amd64/1795205506_9.1', ffmpeg: '707d4fa675932cc310e39e1506ac9224049786119689e345fed1c453a8a0896e', ffprobe: '5e4c53c9c86d6371027efa83d62c2cea00e02ded0234d8cc952d06c9259e4b33' },
  'linux-arm64': { at: 'linux/arm64/1795204341_9.1', ffmpeg: 'e42242dd20b01cf9fe6cff1902b6e5e72be07c2b551d95abc8f332cdb0ff7d86', ffprobe: 'a1561aa2136bce9f51dac9b13be4480466a3031f82907d551619dcdc3b867ccc' },
}

/** The browser Remotion renders in: its builds of Chrome Headless Shell, for the version its renderer is made for, and the SHA-256 of each. */
const CHROME_VERSION = '158.0.8127.2'
const CHROME: Record<string, { name: string; sha256: string }> = {
  'darwin-arm64': { name: 'mac-arm64', sha256: '8b7c8d0c0a04a7d32ade612b51ac9ae1aa7d674d9eb0bb6f794eee253b835a04' },
  'linux-x64': { name: 'linux-x64', sha256: '37efc23c796de6a7ae6360b545434863e1c35d9cabc7fddc8036e8c6e00697e8' },
  'linux-arm64': { name: 'linux-arm64', sha256: '9d48943eb88a60d34d0c4213f59ceebc807b182fb28cbb4ee5283c047b81b26b' },
}

const kitFile = (name: string, suffix = '.json') => path.join(import.meta.dirname, `${name}-kit${suffix}`)
const version = (name: string, pkg: string): string => JSON.parse(fs.readFileSync(kitFile(name), 'utf8')).dependencies[pkg]
export const REMOTION_VERSION = version('remotion', 'remotion')
const HYPERFRAMES_VERSION = version('hyperframes', '@hyperframes/producer')
const NAMES: Record<Kit, string> = { ffmpeg: 'ffmpeg', remotion: 'Remotion', hyperframes: 'HyperFrames' }
const here = `${process.platform}-${process.arch}`
const versions = { ffmpeg: FFMPEG_VERSION, remotion: REMOTION_VERSION, hyperframes: HYPERFRAMES_VERSION }
export const kitDir = (kit: Kit) => path.join(TOOLS, `${kit}-${versions[kit]}`)
export const browserDir = path.join(TOOLS, `chrome-${CHROME_VERSION}`)

/** Why a kit cannot be used on this computer at all, or null. */
export function kitProblem(kit: Kit): string | null {
  const boxing = problem()
  if (boxing) return boxing
  if (kit === 'ffmpeg' && !FFMPEG[here]) return `There is no build of ffmpeg for this kind of computer (${here}).`
  if (kit !== 'ffmpeg' && !CHROME[here]) return `${NAMES[kit]} does not run on this kind of computer (${here}).`
  if (kit !== 'ffmpeg' && process.platform === 'linux' && !glibcAtLeast(2, 35)) return 'The video renderer needs a newer Linux: one with glibc 2.35 or later, such as Ubuntu 22.04.'
  return null
}

interface Fetching {
  promise: Promise<string>
  /** What it is doing, in words. */
  step: string
}
const fetching = new Map<Kit, Fetching>()
/** Why the last try to fetch a kit failed, until one succeeds. */
const failures = new Map<Kit, string>()

/** How a kit stands, in a line for the bot, or null when it is there. */
export function kitNote(kit: Kit): string | null {
  if (fs.existsSync(kitDir(kit)) && (kit === 'ffmpeg' || fs.existsSync(browserDir))) return null
  const now = fetching.get(kit)
  if (now) return `${NAMES[kit]} is being set up on this computer: ${now.step}.`
  const failed = failures.get(kit)
  return failed ? `Setting up ${NAMES[kit]} failed last time (${failed}); it is tried again when a tool needs it.` : `${NAMES[kit]} is set up on this computer the first time a tool needs it.`
}

/** The kit's folder, set up first when it is not there yet. Every caller waits for the one setting-up under way. */
export function ensureKit(kit: Kit): Promise<string> {
  const dir = kitDir(kit)
  if (fs.existsSync(dir) && (kit === 'ffmpeg' || fs.existsSync(browserDir))) return Promise.resolve(dir)
  const why = kitProblem(kit)
  if (why) return Promise.reject(new Error(why))
  const under = fetching.get(kit)
  if (under) return under.promise
  const now: Fetching = { step: 'starting', promise: Promise.resolve('') }
  now.promise = (async () => {
    try {
      const step = (s: string) => (now.step = s)
      if (kit === 'ffmpeg') await setUpFfmpeg(dir, step)
      else {
        await install(dir, (into) => packages(kit, into, step))
        await install(browserDir, (into) => setUpBrowser(into, step))
      }
      failures.delete(kit)
      return dir
    } catch (e) {
      failures.set(kit, String((e as Error)?.message ?? e).split('\n')[0])
      throw e
    } finally {
      fetching.delete(kit)
    }
  })()
  fetching.set(kit, now)
  return now.promise
}

/** A folder beside where the kit goes, to put it together in; staging folders left by a server that stopped are cleared first. */
function staging(dir: string): string {
  fs.mkdirSync(TOOLS, { recursive: true })
  const prefix = `.${path.basename(dir)}-`
  for (const name of fs.readdirSync(TOOLS)) {
    const at = path.join(TOOLS, name)
    if (name.startsWith(prefix) && Date.now() - fs.statSync(at).mtimeMs > 6 * 3600_000) fs.rmSync(at, { recursive: true, force: true })
  }
  return fs.mkdtempSync(path.join(TOOLS, prefix))
}

/** Gives the whole kit its name. When another server got there first, theirs is kept. */
function finish(from: string, dir: string) {
  try {
    fs.renameSync(from, dir)
  } catch (e) {
    fs.rmSync(from, { recursive: true, force: true })
    if (!fs.existsSync(dir)) throw e
  }
}

// ---- downloads

/** Fetches `url` into `file`, and gives its digest by `algorithm` (hex for sha256, base64 for sha512, as each is published). */
export async function download(url: string, file: string, algorithm: 'sha256' | 'sha512', progress?: (bytes: number, total: number) => void): Promise<string> {
  const res = await fetch(url, { signal: AbortSignal.timeout(15 * 60_000) })
  if (!res.ok || !res.body) throw new Error(`${new URL(url).host} answered ${res.status} for ${path.basename(new URL(url).pathname)}`)
  const total = Number(res.headers.get('content-length') ?? 0)
  const hash = crypto.createHash(algorithm)
  let bytes = 0
  const counting = async function* (source: AsyncIterable<Uint8Array>) {
    for await (const chunk of source) {
      hash.update(chunk)
      bytes += chunk.length
      progress?.(bytes, total)
      yield chunk
    }
  }
  await pipeline(Readable.fromWeb(res.body as never), counting, fs.createWriteStream(file))
  return hash.digest(algorithm === 'sha256' ? 'hex' : 'base64')
}

/**
 * One file out of a ZIP archive, by its name. Only what these downloads use is read: files stored
 * as they are or deflated, and archives under 4 GB.
 */
function* zipEntries(zip: Buffer) {
  let end = -1
  for (let at = zip.length - 22; at >= Math.max(0, zip.length - 65_557); at--) {
    if (zip.readUInt32LE(at) === 0x06054b50) {
      end = at
      break
    }
  }
  if (end < 0) throw new Error('That is not a ZIP archive.')
  const count = zip.readUInt16LE(end + 10)
  let at = zip.readUInt32LE(end + 16)
  for (let i = 0; i < count; i++) {
    if (zip.readUInt32LE(at) !== 0x02014b50) throw new Error('The ZIP archive is damaged.')
    const method = zip.readUInt16LE(at + 10)
    const compressed = zip.readUInt32LE(at + 20)
    const nameLength = zip.readUInt16LE(at + 28)
    const extraLength = zip.readUInt16LE(at + 30)
    const commentLength = zip.readUInt16LE(at + 32)
    const local = zip.readUInt32LE(at + 42)
    const entry = zip.subarray(at + 46, at + 46 + nameLength).toString('utf8')
    yield { entry, data: () => {
      if (zip.readUInt32LE(local) !== 0x04034b50) throw new Error('The ZIP archive is damaged.')
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28)
      const data = zip.subarray(start, start + compressed)
      if (method === 0) return Buffer.from(data)
      if (method === 8) return zlib.inflateRawSync(data)
      throw new Error(`The ZIP archive packs ${entry} in a way that cannot be read here.`)
    } }
    at += 46 + nameLength + extraLength + commentLength
  }
}

export function unzipOne(zip: Buffer, name: string): Buffer {
  for (const { entry, data } of zipEntries(zip)) if (entry === name || entry.endsWith(`/${name}`)) return data()
  throw new Error(`The ZIP archive has no ${name}.`)
}

const mb = (bytes: number) => `${Math.round(bytes / 1e6)} MB`

/** Where ffmpeg finds fonts for captions and text, on macOS and Linux: the system's, which its box lets it read. */
const FONTS = `<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig>
  <dir>/System/Library/Fonts</dir>
  <dir>/Library/Fonts</dir>
  <dir>/usr/share/fonts</dir>
  <dir>/usr/local/share/fonts</dir>
</fontconfig>
`

async function setUpFfmpeg(dir: string, step: (said: string) => void) {
  const build = FFMPEG[here]
  const into = staging(dir)
  try {
    for (const program of ['ffmpeg', 'ffprobe'] as const) {
      const zip = path.join(into, `${program}.zip`)
      const digest = await download(`${FFMPEG_SITE}${build.at}/${program}.zip`, zip, 'sha256', (bytes, total) => step(`downloading ${program}, ${mb(bytes)}${total ? ` of ${mb(total)}` : ''}`))
      if (digest !== build[program]) throw new Error(`the download of ${program} is not the file its site published`)
      fs.writeFileSync(path.join(into, program), unzipOne(fs.readFileSync(zip), program), { mode: 0o755 })
      fs.rmSync(zip)
    }
    // These builds look for their font settings where they were built; these say where the system's fonts are.
    fs.writeFileSync(path.join(into, 'fonts.conf'), FONTS)
    finish(into, dir)
  } catch (e) {
    fs.rmSync(into, { recursive: true, force: true })
    throw e
  }
}

// ---- Packages from the pinned lockfiles

interface Locked {
  resolved?: string
  integrity?: string
  os?: string[]
  cpu?: string[]
  libc?: string[]
  dev?: boolean
  link?: boolean
}

let glibc: string | null | undefined
/** The version of glibc this Linux runs on, or null for another C library. */
const glibcVersion = () => (glibc === undefined ? (glibc = (process.report?.getReport() as { header?: { glibcVersionRuntime?: string } } | undefined)?.header?.glibcVersionRuntime ?? null) : glibc)
/** The C library this Linux runs on, as npm names it. */
const libc = () => (glibcVersion() ? 'glibc' : 'musl')
const glibcAtLeast = (major: number, minor: number) => {
  const [a, b] = (glibcVersion() ?? '0.0').split('.').map(Number)
  return a > major || (a === major && b >= minor)
}

/** Whether a package is for this computer: npm's os, cpu and libc fields, where "!x" leaves x out. */
export function fitsHere(p: Locked, platform = process.platform, arch = process.arch, c = () => libc()): boolean {
  const fits = (list: string[] | undefined, value: string) => {
    if (!list?.length) return true
    if (list.includes(`!${value}`)) return false
    const wanted = list.filter((v) => !v.startsWith('!'))
    return !wanted.length || wanted.includes(value)
  }
  return fits(p.os, platform) && fits(p.cpu, arch) && (platform !== 'linux' || fits(p.libc, c()))
}

const run = (command: string, args: string[], options: { cwd?: string; env?: NodeJS.ProcessEnv; timeout?: number } = {}) =>
  new Promise<void>((resolve, reject) =>
    execFile(command, args, { maxBuffer: 16 * 1024 * 1024, ...options }, (error, _stdout, stderr) => (error ? reject(new Error(String(stderr || error.message).trim().split('\n').slice(-3).join(' '))) : resolve())),
  )

/** Runs `work` on each of `items`, at most `at` at a time. */
async function inTurn<T>(items: T[], at: number, work: (item: T) => Promise<void>) {
  let next = 0
  await Promise.all(Array.from({ length: Math.min(at, items.length) }, async () => {
    while (next < items.length) await work(items[next++])
  }))
}

/** Where the browser Remotion renders in is, in a kit: its one program, called chrome-headless-shell (headless_shell on Linux on ARM). */
export function browserIn(dir: string): string {
  const root = path.join(dir, 'chrome')
  const look = (at: string, depth: number): string | undefined => {
    for (const entry of fs.existsSync(at) ? fs.readdirSync(at, { withFileTypes: true }) : []) {
      const p = path.join(at, entry.name)
      if (entry.isFile() && (entry.name === 'chrome-headless-shell' || entry.name === 'headless_shell')) return p
      if (entry.isDirectory() && depth < 4) {
        const found = look(p, depth + 1)
        if (found) return found
      }
    }
    return undefined
  }
  const found = look(root, 0)
  if (!found) throw new Error('Chrome Headless Shell is missing from its folder on this computer.')
  return found
}

const installing = new Map<string, Promise<string>>()

function install(dir: string, build: (into: string) => Promise<void>): Promise<string> {
  if (fs.existsSync(dir)) return Promise.resolve(dir)
  const pending = installing.get(dir)
  if (pending) return pending
  const into = staging(dir)
  const work = build(into).then(() => {
    finish(into, dir)
    return dir
  }).finally(() => {
    installing.delete(dir)
    fs.rmSync(into, { recursive: true, force: true })
  })
  installing.set(dir, work)
  return work
}

async function packages(name: string, into: string, step: (said: string) => void) {
  fs.copyFileSync(kitFile(name), path.join(into, 'package.json'))
  const file = kitFile(name, '.lock.json')
  fs.copyFileSync(file, path.join(into, 'package-lock.json'))
  const lock = JSON.parse(fs.readFileSync(file, 'utf8')) as { packages: Record<string, Locked> }
  const wanted = Object.entries(lock.packages).filter(([key, p]) => key && !p.dev && !p.link && fitsHere(p))
  let done = 0
  const tarballs = fs.mkdtempSync(path.join(into, '.tarballs-'))
  await inTurn(wanted, 8, async ([key, p]) => {
    if (!p.resolved || !p.integrity?.startsWith('sha512-') || new URL(p.resolved).host !== 'registry.npmjs.org') throw new Error(`the lockfile names ${key} oddly`)
    const file = path.join(tarballs, `${crypto.randomBytes(6).toString('hex')}.tgz`)
    if (`sha512-${await download(p.resolved, file, 'sha512')}` !== p.integrity) throw new Error(`the download of ${key.replace(/^.*node_modules\//, '')} is not the package npm published`)
    const to = path.join(into, key)
    fs.mkdirSync(to, { recursive: true })
    await run('tar', ['-xzf', file, '-C', to, '--strip-components=1'])
    fs.rmSync(file)
    step(`downloading ${name}, ${++done} of ${wanted.length} packages`)
  })
  fs.rmSync(tarballs, { recursive: true, force: true })
  if (name === 'remotion') {
    const browser = path.join(into, 'node_modules', '@remotion', 'renderer', 'dist', 'browser')
    const made = /TESTED_VERSION = '([^']+)'/.exec(fs.readFileSync(path.join(browser, 'get-chrome-download-url.js'), 'utf8'))?.[1]
    if (made !== CHROME_VERSION) throw new Error(`Remotion requires browser ${made}.`)
  }
}

async function setUpBrowser(into: string, step: (said: string) => void) {
  const chrome = CHROME[here]
  const zip = path.join(into, 'chrome.zip')
  const digest = await download(`https://remotion.media/chromium-headless-shell-${chrome.name}-${CHROME_VERSION}.zip?clear`, zip, 'sha256', (bytes, total) => step(`downloading Chrome, ${mb(bytes)}${total ? ` of ${mb(total)}` : ''}`))
  if (digest !== chrome.sha256) throw new Error('The browser download failed verification.')
  const archive = fs.readFileSync(zip)
  fs.rmSync(zip)
  for (const { entry, data } of zipEntries(archive)) {
    if (entry.endsWith('/')) continue
    if (path.isAbsolute(entry) || entry.split('/').includes('..')) throw new Error('Invalid path in browser archive.')
    const file = path.join(into, 'chrome', entry)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, data(), { mode: 0o755 })
  }
  browserIn(into)
}

export async function speechKit(model: string, digest: string) {
  const engine = await install(path.join(TOOLS, `sherpa-onnx-${version('voice', 'sherpa-onnx-node')}-${here}`), (into) => packages('voice', into, () => {}))
  const name = `vits-piper-${model}-medium`
  const voice = await install(path.join(TOOLS, `${name}-${digest.slice(0, 8)}`), async (into) => {
    const file = path.join(into, 'voice.tar.bz2')
    const url = `https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/${name}.tar.bz2`
    if (await download(url, file, 'sha256') !== digest) throw new Error('The voice download failed verification.')
    await run('tar', ['-xjf', file, '-C', into, '--strip-components=1'])
    fs.rmSync(file)
  })
  return { engine, voice }
}
