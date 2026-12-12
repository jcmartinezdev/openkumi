// Video Studio's editing tools: ffmpeg and ffprobe from its kit (kits.ts), run boxed in
// (sandbox.ts) on the bot's workspace. They read the workspace and nothing else of the computer,
// reach no network, and write only into their run's folder, which is emptied into the workspace
// where the bot said. So the bot can give ffmpeg any arguments it likes.
import fs from 'node:fs'
import path from 'node:path'
import { BASE, workspaceDir } from '../config.ts'
import type { Tool, ToolContext } from '../tools.ts'
import * as ws from '../workspace.ts'
import { ensureKit } from './kits.ts'
import { type Ran, lastLines, publish, readMade, runBoxed, runFolder } from './run.ts'

const MINUTE = 60_000

const params = (properties: Record<string, unknown>, required: string[] = []) => ({ type: 'object', properties, required, additionalProperties: false })

/** A file of the bot's own workspace that is there: the programs can read nothing else. */
export function workspaceFile(botId: string, given: unknown): { abs: string; rel: string } {
  const target = ws.resolve(botId, given)
  if (target.readOnly || !target.rel) throw new Error('Name a file in your workspace, such as files/inbox/clip.mov.')
  if (!fs.existsSync(target.abs)) throw new Error(`There is no file at ${target.rel}.`)
  if (fs.statSync(target.abs).isDirectory()) throw new Error(`${target.rel} is a folder.`)
  return { abs: target.abs, rel: target.rel }
}

/** Where in the workspace something made is to go. */
export function workspaceOutput(botId: string, given: unknown): { abs: string; rel: string } {
  const target = ws.resolve(botId, given)
  if (target.readOnly || !target.rel) throw new Error('Name where in your workspace it goes, such as files/videos/short.mp4.')
  if (fs.existsSync(target.abs) && fs.statSync(target.abs).isDirectory()) throw new Error(`${target.rel} is a folder: name a file in it.`)
  return { abs: target.abs, rel: target.rel }
}

/** Runs ffmpeg or ffprobe from the kit, on the bot's workspace, writing only into `out`. */
export async function program(name: 'ffmpeg' | 'ffprobe', args: string[], ctx: ToolContext, out: string, timeoutMs: number, cwd = workspaceDir(ctx.bot.id)): Promise<Ran> {
  const kit = await ensureKit('ffmpeg')
  const exe = path.join(kit, name)
  const workspace = workspaceDir(ctx.bot.id)
  const env = { HOME: out, TMPDIR: out, LANG: 'C.UTF-8', FONTCONFIG_FILE: path.join(kit, 'fonts.conf') }
  return runBoxed(exe, args, { box: { read: [workspace, kit], write: [out], run: [exe], network: 'none', closed: [BASE] }, cwd, env, signal: ctx.signal, timeoutMs })
}

/** What ffprobe says of a file. */
interface Probe {
  format?: { duration?: string; size?: string; format_name?: string }
  streams?: {
    codec_type?: string
    codec_name?: string
    width?: number
    height?: number
    avg_frame_rate?: string
    channels?: number
    sample_rate?: string
    disposition?: { attached_pic?: number }
  }[]
}

export async function probe(rel: string, ctx: ToolContext): Promise<Probe> {
  const out = runFolder()
  try {
    const ran = await program('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', rel], ctx, out, 2 * MINUTE)
    if (ran.code !== 0) throw new Error(`ffprobe could not read ${rel}: ${lastLines(ran.stderr, 5) || 'it is not a video, sound or picture file'}`)
    return JSON.parse(ran.stdout) as Probe
  } finally {
    fs.rmSync(out, { recursive: true, force: true })
  }
}

/** Seconds as minutes and seconds, to a tenth: 0:42.3. */
export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, '0')}`
const megabytes = (bytes: number) => (bytes >= 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} KB`)

/** The moving picture of a file, when it has one: not a still, nor a cover picture in a sound file. */
export const pictureOf = (p: Probe) => p.streams?.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic)
export const soundOf = (p: Probe) => p.streams?.find((s) => s.codec_type === 'audio')
export const durationOf = (p: Probe) => Number(p.format?.duration) || 0

function fps(rate: string | undefined): string {
  const [n, d] = (rate ?? '').split('/').map(Number)
  if (!n || !d) return ''
  const value = n / d
  return `${Number.isInteger(value) ? value : value.toFixed(2)} fps`
}

/** A file's facts in a few lines. */
export function described(rel: string, p: Probe, bytes: number): string {
  const seconds = durationOf(p)
  const picture = pictureOf(p)
  const sound = soundOf(p)
  const still = picture && (!seconds || ['png', 'mjpeg', 'webp', 'bmp', 'tiff'].includes(picture.codec_name ?? '') && seconds < 0.1)
  // ffprobe names a family of formats ("mov,mp4,m4a,…"): the one the file is named for, when it is among them.
  const formats = p.format?.format_name?.split(',') ?? []
  const format = formats.find((f) => f === path.extname(rel).slice(1).toLowerCase()) ?? formats[0]
  const lines = [`${rel}: ${still ? 'a picture' : clock(seconds)}, ${megabytes(bytes)}${format ? `, ${format}` : ''}`]
  if (picture) lines.push(`${still ? 'Picture' : 'Video'}: ${picture.codec_name}, ${picture.width}×${picture.height}${still ? '' : `, ${fps(picture.avg_frame_rate)}`}`)
  if (sound) lines.push(`Sound: ${sound.codec_name}, ${sound.channels === 1 ? 'mono' : sound.channels === 2 ? 'stereo' : `${sound.channels} channels`}, ${Math.round(Number(sound.sample_rate) / 100) / 10} kHz`)
  if (!picture && !sound) lines.push('It has neither picture nor sound.')
  return lines.join('\n')
}

/** What a pass over the whole file finds: how loud it is, and where it is silent, black or frozen. */
async function checked(rel: string, p: Probe, ctx: ToolContext): Promise<string[]> {
  const picture = pictureOf(p)
  const sound = soundOf(p)
  const args = ['-nostdin', '-hide_banner', '-nostats', '-i', rel]
  if (sound) args.push('-af', 'ebur128=peak=true:framelog=verbose,silencedetect=n=-50dB:d=1')
  else args.push('-an')
  if (picture) args.push('-vf', 'blackdetect=d=0.5:pix_th=0.10,freezedetect=n=-60dB:d=2')
  else args.push('-vn')
  args.push('-f', 'null', '-')
  const out = runFolder()
  let said: string
  try {
    const ran = await program('ffmpeg', args, ctx, out, 10 * MINUTE)
    if (ran.code !== 0) return [`(The check of the whole file failed: ${lastLines(ran.stderr, 3)})`]
    said = ran.stderr
  } finally {
    fs.rmSync(out, { recursive: true, force: true })
  }
  const lines: string[] = []
  const loudness = /I:\s+(-?[\d.]+) LUFS/.exec(said.slice(said.lastIndexOf('Integrated loudness')))
  const peak = /Peak:\s+(-?[\d.inf]+) dBFS/.exec(said.slice(said.lastIndexOf('True peak')))
  if (loudness) lines.push(`Loudness: ${loudness[1]} LUFS${peak ? `, true peak ${peak[1]} dBFS` : ''} (YouTube and phones play about −14 LUFS; keep the peak under −1).`)
  const stretches = (name: string, start: RegExp, end: RegExp) => {
    const starts = [...said.matchAll(start)].map((m) => Number(m[1]))
    const ends = [...said.matchAll(end)].map((m) => Number(m[1]))
    if (!starts.length) return
    const shown = starts.slice(0, 10).map((s, i) => `${clock(s)}–${ends[i] !== undefined ? clock(ends[i]) : 'the end'}`)
    lines.push(`${name}: ${shown.join(', ')}${starts.length > 10 ? ` and ${starts.length - 10} more` : ''}.`)
  }
  if (sound) stretches('Silent (under −50 dB for a second or more)', /silence_start: (-?[\d.]+)/g, /silence_end: (-?[\d.]+)/g)
  if (picture) {
    // blackdetect says each stretch on one line; freezedetect in lines of their own.
    const black = [...said.matchAll(/black_start:([\d.]+) black_end:([\d.]+)/g)]
    if (black.length) lines.push(`Black: ${black.slice(0, 10).map((m) => `${clock(Number(m[1]))}–${clock(Number(m[2]))}`).join(', ')}${black.length > 10 ? ` and ${black.length - 10} more` : ''}.`)
    stretches('Frozen (the picture does not change for 2 seconds or more)', /freeze_start: ([\d.]+)/g, /freeze_end: ([\d.]+)/g)
  }
  if (!lines.length) lines.push(picture ? 'No silent, black or frozen stretches.' : 'No silent stretches.')
  return lines
}

const videoInfo: Tool = {
  name: 'video_info',
  description:
    'What a video, sound or picture file in your workspace is: how long, its size, picture and sound. By default it also goes ' +
    'through the whole file (up to 20 minutes long) for how loud it is and where it is silent, black or frozen: use it on what ' +
    'you made before you show it.',
  parameters: params(
    {
      path: { type: 'string', description: 'The file, by path in your workspace, e.g. files/inbox/clip.mov' },
      checks: { type: 'boolean', description: 'Go through the whole file for loudness and silent, black or frozen stretches (default true)' },
    },
    ['path'],
  ),
  run: async (a, ctx) => {
    const file = workspaceFile(ctx.bot.id, a.path)
    const p = await probe(file.rel, ctx)
    const facts = described(file.rel, p, fs.statSync(file.abs).size)
    const seconds = durationOf(p)
    const media = !!(soundOf(p) || (pictureOf(p) && seconds >= 0.1))
    if (a.checks === false || !media) return facts
    if (seconds > 20 * 60) return `${facts}\n(Longer than 20 minutes: not gone through for loudness and silent, black or frozen stretches.)`
    return [facts, ...(await checked(file.rel, p, ctx))].join('\n')
  },
}

/** Options the tool sets itself, which the bot's arguments are not to repeat. */
const OWN = new Set(['-y', '-n', '-nostdin', '-stdin'])
/** ffmpeg's ways of recording from a camera, microphone or screen, which the box keeps it from too; said plainly here. */
const CAPTURE = new Set(['avfoundation', 'x11grab', 'kmsgrab', 'fbdev', 'v4l2', 'video4linux2', 'alsa', 'pulse', 'jack', 'oss', 'sndio', 'openal', 'dshow', 'gdigrab'])

const ffmpegTool: Tool = {
  name: 'ffmpeg',
  description:
    'Run ffmpeg on files in your workspace: cut, join, resize, crop, speed up, add music or captions, change the format, make a GIF, take ' +
    'the sound out, and anything else ffmpeg does. Give its arguments as a list, everything that comes between "ffmpeg" and the file it ' +
    'makes, with paths relative to your workspace (e.g. ["-i", "files/inbox/clip.mov", "-vf", "scale=1080:-2", "-c:a", "copy"]), and ' +
    'where the result goes. One result file a call; a name with %03d in it makes numbered files. It runs boxed in: it reads only your ' +
    'workspace, writes only the result, and has no network, so put everything it needs in your workspace first. It may take minutes.',
  parameters: params(
    {
      args: { type: 'array', items: { type: 'string' }, description: 'ffmpeg’s arguments, without the output file' },
      output: { type: 'string', description: 'Where the result goes, by path in your workspace, e.g. files/videos/clip-short.mp4. An existing file there is replaced.' },
    },
    ['args', 'output'],
  ),
  run: async (a, ctx) => {
    const args = Array.isArray(a.args) ? a.args.map((arg: unknown) => String(arg ?? '')) : []
    if (!args.length) throw new Error('Give ffmpeg its arguments, such as ["-i", "files/inbox/clip.mov", "-t", "10"].')
    if (args.length > 300 || args.some((arg) => arg.length > 20_000)) throw new Error('Those arguments are too long.')
    if (args.some((arg, i) => args[i - 1] === '-f' && CAPTURE.has(arg.toLowerCase()))) throw new Error('ffmpeg cannot record from a camera, a microphone or the screen here: it works on files.')
    const absolute = args.find((arg) => /^(\/|~|[A-Za-z]:\\)/.test(arg))
    if (absolute) throw new Error(`"${absolute}" is not a path in your workspace: give paths relative to it, such as files/inbox/clip.mov.`)
    const output = workspaceOutput(ctx.bot.id, a.output)
    if (!path.extname(output.rel)) throw new Error('Give the result a name that ends in its kind, such as .mp4, .mov, .gif, .mp3 or .png.')
    const out = runFolder()
    try {
      const made = path.join(out, path.basename(output.abs))
      const ran = await program('ffmpeg', ['-nostdin', '-hide_banner', '-y', ...args.filter((arg) => !OWN.has(arg)), made], ctx, out, 25 * MINUTE)
      if (ran.timedOut) throw new Error('ffmpeg ran for 25 minutes without finishing, and was stopped. Make less at a time.')
      if (ran.code !== 0) throw new Error(`ffmpeg failed:\n${lastLines(ran.stderr) || `it ended with ${ran.code}`}`)
      const files = fs.readdirSync(out)
      if (!files.length) throw new Error(`ffmpeg finished but made nothing.\n${lastLines(ran.stderr, 10)}`)
      const relFolder = path.posix.dirname(output.rel)
      publish(ctx.bot.id, out, files.map((name) => ({ from: path.join(out, name), to: path.posix.join(relFolder, name) })))
      if (files.length > 1 || !fs.existsSync(output.abs)) return `Made ${files.length} files in ${relFolder}: ${files.slice(0, 20).join(', ')}${files.length > 20 ? ', …' : ''}.`
      return `Made it.\n${described(output.rel, await probe(output.rel, ctx), fs.statSync(output.abs).size)}`
    } finally {
      fs.rmSync(out, { recursive: true, force: true })
    }
  },
}

/** The most frames a contact sheet holds, and how wide or tall it gets. */
const MOST_FRAMES = 16
const SHEET = 1440

const lookAtVideo: Tool = {
  name: 'look_at_video',
  description:
    'Look at a video (or a picture) in your workspace: frames spread over it, or over the part between from and to, on one sheet, ' +
    'left to right and top to bottom. Use it to check what you made before you show it: text that runs off the edge, a frame that ' +
    'is black or wrong, a cut in the wrong place. The sheet is also saved in files/looks/.',
  parameters: params(
    {
      path: { type: 'string', description: 'The video or picture, by path in your workspace' },
      frames: { type: 'integer', description: `How many frames, 1 to ${MOST_FRAMES} (default 9)` },
      from: { type: 'number', description: 'From this many seconds in (default the start)' },
      to: { type: 'number', description: 'Up to this many seconds in (default the end)' },
    },
    ['path'],
  ),
  run: async (a, ctx) => {
    const file = workspaceFile(ctx.bot.id, a.path)
    const p = await probe(file.rel, ctx)
    const picture = pictureOf(p)
    if (!picture?.width || !picture.height) throw new Error(`${file.rel} has no picture to look at.`)
    const seconds = durationOf(p)
    const still = seconds < 0.1
    const count = still ? 1 : Math.max(1, Math.min(MOST_FRAMES, Math.round(Number(a.frames) || 9)))
    const from = Math.max(0, Math.min(seconds, Number(a.from) || 0))
    const to = a.to == null ? seconds : Math.max(from, Math.min(seconds, Number(a.to)))
    const times = Array.from({ length: count }, (_, i) => from + ((i + 0.5) * (to - from)) / count)
    const columns = count === 1 ? 1 : count <= 4 ? 2 : count <= 9 ? 3 : 4
    const rows = Math.ceil(count / columns)
    // Every frame the same size, as large as the sheet lets them be.
    const fit = Math.min(SHEET / columns / picture.width, SHEET / rows / picture.height, 1)
    const width = Math.max(2, 2 * Math.floor((picture.width * fit) / 2))
    const height = Math.max(2, 2 * Math.floor((picture.height * fit) / 2))
    const out = runFolder()
    try {
      for (const [i, t] of times.entries()) {
        const args = ['-nostdin', '-hide_banner', '-loglevel', 'error', ...(still ? [] : ['-ss', t.toFixed(3)]), '-i', file.rel, '-frames:v', '1', '-vf', `scale=${width}:${height}`, '-q:v', '3', path.join(out, `f${String(i).padStart(2, '0')}.jpg`)]
        const ran = await program('ffmpeg', args, ctx, out, 2 * MINUTE)
        if (ran.code !== 0) throw new Error(`A frame at ${clock(t)} could not be taken: ${lastLines(ran.stderr, 3)}`)
      }
      const sheet = path.join(out, 'sheet.jpg')
      if (count === 1) fs.renameSync(path.join(out, 'f00.jpg'), sheet)
      else {
        const ran = await program('ffmpeg', ['-nostdin', '-hide_banner', '-loglevel', 'error', '-framerate', '1', '-i', path.join(out, 'f%02d.jpg'), '-vf', `tile=${columns}x${rows}:padding=6:margin=6:color=white`, '-frames:v', '1', '-q:v', '3', sheet], ctx, out, 2 * MINUTE)
        if (ran.code !== 0) throw new Error(`The frames could not be put on one sheet: ${lastLines(ran.stderr, 3)}`)
      }
      const data = readMade(out, sheet)
      const saved = `files/looks/${path.basename(file.rel, path.extname(file.rel))}-frames.jpg`
      publish(ctx.bot.id, out, [{ from: sheet, to: saved }])
      ctx.picture?.({ data: data.toString('base64'), mimeType: 'image/jpeg' })
      const at = still ? `${file.rel}, ${picture.width}×${picture.height}` : `${count} frames of ${file.rel}, at ${times.map(clock).join(', ')}`
      return `${at}. ${ctx.seesPictures ? 'They are in the picture that comes with this answer' : 'You cannot be shown the picture here'}; saved as ${saved}, which show_files shows the user.`
    } finally {
      fs.rmSync(out, { recursive: true, force: true })
    }
  },
}

export const editingTools: Tool[] = [videoInfo, ffmpegTool, lookAtVideo]
