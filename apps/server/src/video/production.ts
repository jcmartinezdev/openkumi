import fs from 'node:fs'
import path from 'node:path'
import { BASE } from '../config.ts'
import type { Tool, ToolContext } from '../tools.ts'
import { parseCaptions, subtitles, timed, type Cue } from './captions.ts'
import { durationOf, pictureOf, probe, program, soundOf, workspaceFile, workspaceOutput } from './editing.ts'
import { speechKit } from './kits.ts'
import { codeOf, nodeProgram } from './remotion.ts'
import { lastLines, publish, runBoxed, runFolder } from './run.ts'

const params = (properties: Record<string, unknown>, required = ['output']) => ({ type: 'object', properties, required, additionalProperties: false })
const string = { type: 'string' }
const number = { type: 'number' }

function bounded(value: unknown, min: number, max: number, name: string) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) throw new Error(`${name} must be between ${min} and ${max}.`)
  return value
}

function destination(ctx: ToolContext, given: unknown, extensions: string[]) {
  const { abs, rel } = workspaceOutput(ctx.bot.id, given)
  const ext = path.extname(rel).toLowerCase()
  if (!extensions.includes(ext)) throw new Error(`Choose a file ending in ${extensions.join(' or ')}.`)
  if (fs.existsSync(abs)) throw new Error(`${rel} already exists. Choose a new output file.`)
  return { rel, ext }
}

function captionFile(out: string, dest: { rel: string; ext: string }, cues: Cue[]) {
  const from = path.join(out, 'captions' + dest.ext)
  fs.writeFileSync(from, subtitles(cues, dest.ext === '.vtt'))
  return { from, to: dest.rel }
}

async function encode(ctx: ToolContext, out: string, args: string[], dest: { rel: string; ext: string }) {
  const from = path.join(out, 'result' + dest.ext)
  const ran = await program('ffmpeg', ['-nostdin', '-v', 'error', ...args, from], ctx, out, 20 * 60_000, out)
  if (ran.timedOut) throw new Error('Encoding stopped after 20 minutes.')
  if (ran.code !== 0) throw new Error(`Could not encode ${dest.rel}. ${lastLines(ran.stderr, 6)}`)
  publish(ctx.bot.id, out, [{ from, to: dest.rel }])
}

const voiceModels: Record<string, [string, string]> = {
  alan: ['en_GB-alan', 'a48d4017da0f77668b27bed63fe6e04dd64c6397e1fadad4f460efb0ef7c9012'],
  ryan: ['en_US-ryan', 'c546af78b6395b4e7c4ce1ed899438b64426a362f5d4ec5fecd090ded9ad7505'],
  lessac: ['en_US-lessac', '9e3febfacf0abf4270172d2958bcec246032b7e88efc2720840cc80c93de334e'],
  thorsten: ['de_DE-thorsten', '50487d9c95fdf2191f31d2588569381063ba1591dcd4c7d4bdd30f12b2191714'],
  siwis: ['fr_FR-siwis', '375909aa30842b3a4efa10b1beb1d761af792960ae6873b4d53889f96c66195b'],
  davefx: ['es_ES-davefx', 'a3f6beb54a9cb893279f72978a22f807a4d9fc9c7848157b524d5cc7b7f58b22'],
  faber: ['pt_BR-faber', '7add3f923ad6bc25ca8a192805fd1a64d1b3893e4611c4a9719545a825039a83'],
}

const voiceover: Tool = {
  name: 'video_voiceover',
  description: 'Synthesize local narration to a new WAV. Put each spoken phrase on a separate line for optional SRT or WebVTT captions timed from the actual speech. Downloads only the engine and selected voice on first use.',
  parameters: params({
    text: { ...string, description: 'Script, up to 12,000 characters, 500 per line. Use short phrases for captions.' },
    output: string, captions: { ...string, description: 'Optional new .srt or .vtt file' },
    voice: { ...string, enum: Object.keys(voiceModels), description: 'US English lessac (default) or ryan, British alan, German thorsten, Spanish davefx, French siwis, Brazilian Portuguese faber.' },
    speed: { ...number, minimum: 0.6, maximum: 1.6 }, pause: { ...number, description: 'Seconds between lines (default 0.2)' },
  }, ['text', 'output']),
  run: async (a, ctx) => {
    const dest = destination(ctx, a.output, ['.wav'])
    const captions = a.captions == null ? null : destination(ctx, a.captions, ['.srt', '.vtt'])
    const id = a.voice ?? 'lessac'
    if (typeof id !== 'string' || !Object.hasOwn(voiceModels, id)) throw new Error(`Choose a voice from ${Object.keys(voiceModels).join(', ')}.`)
    const [model, digest] = voiceModels[id]
    const lines = typeof a.text === 'string' ? a.text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean) : []
    if (!lines.length || a.text.length > 12000 || lines.length > 500 || lines.some((s) => s.length > 500)) throw new Error('Give a script up to 12,000 characters in 1 to 500 lines, up to 500 characters each.')
    const speed = bounded(a.speed ?? 1, 0.6, 1.6, 'speed')
    const pause = bounded(a.pause ?? 0.2, 0, 10, 'pause')
    const { engine, voice } = await speechKit(model, digest)
    const node = nodeProgram()
    const worker = path.join(import.meta.dirname, 'voice-render.mjs')
    const out = runFolder()
    try {
      const file = path.join(out, 'job.json')
      fs.writeFileSync(file, JSON.stringify({ engine, voice, model, speed, pause, lines }))
      const ran = await runBoxed(node.exe, [worker, file], {
        box: { read: [worker, engine, voice], write: [out], run: [node.exe], code: [...codeOf(node), engine], network: 'none', closed: [BASE] },
        cwd: out, env: { HOME: out, TMPDIR: out, LANG: 'en_US.UTF-8', ELECTRON_RUN_AS_NODE: '1' },
        signal: ctx.signal, timeoutMs: 10 * 60_000,
      })
      if (ran.timedOut) throw new Error('Narration took over 10 minutes. Split the script into sections.')
      if (ran.code !== 0) throw new Error(`Could not synthesize ${id}. ${lastLines(ran.stderr, 12)}`)
      const times: number[][] = JSON.parse(ran.stdout.trim().split('\n').at(-1) ?? '[]')
      const cues = timed(lines.map((text, i) => ({ text, start: times[i][0], end: times[i][1] })))
      const files = [{ from: path.join(out, 'voice.wav'), to: dest.rel }]
      if (captions) files.push(captionFile(out, captions, cues))
      publish(ctx.bot.id, out, files)
      return `Narrated ${dest.rel} with ${id} (${cues.at(-1)!.end} s).${captions ? ` Saved ${cues.length} timed captions to ${captions.rel}.` : ''}`
    } finally {
      fs.rmSync(out, { recursive: true, force: true })
    }
  },
}

const captions: Tool = {
  name: 'video_captions',
  description: 'Create or retime plain-text captions from timed cues OR an SRT/WebVTT path. Output a new .srt or .vtt, or supply video and a new .mp4 output to burn them in. Does not transcribe speech.',
  parameters: params({
    path: string, video: string, output: string,
    cues: { type: 'array', items: params({ start: number, end: number, text: string }, ['start', 'end', 'text']), description: 'Start and end in seconds' },
    offset: { ...number, description: 'Shift all captions by seconds, negative for earlier' },
    position: { ...string, enum: ['bottom', 'top'] }, size: { ...number, description: 'Font size relative to 288 high, default 16' },
  }),
  run: async (a, ctx) => {
    const dest = destination(ctx, a.output, ['.srt', '.vtt', '.mp4'])
    if ((a.path == null) === (a.cues == null)) throw new Error('Provide either cues or a subtitle path.')
    let source = a.cues
    if (a.path != null) {
      const file = workspaceFile(ctx.bot.id, a.path)
      const stat = fs.statSync(file.abs)
      if (!/\.(srt|vtt)$/i.test(file.rel) || !stat.isFile() || stat.size > 2_000_000) throw new Error('Choose an SRT or WebVTT file under 2 MB.')
      source = parseCaptions(fs.readFileSync(file.abs, 'utf8'))
    }
    const cues = timed(source, bounded(a.offset ?? 0, -86400, 86400, 'offset'))
    const out = runFolder()
    try {
      if (dest.ext === '.mp4') {
        if (!a.video) throw new Error('Give a video for an MP4 with burned-in captions.')
        const video = workspaceFile(ctx.bot.id, a.video)
        const info = await probe(video.rel, ctx)
        if (!pictureOf(info) || cues[0].start >= durationOf(info)) throw new Error('Choose a video with captions inside its duration.')
        const size = bounded(a.size ?? 16, 8, 48, 'size')
        const style = `FontSize=${size},Alignment=${a.position === 'top' ? 8 : 2},MarginV=20,Outline=1,Shadow=0`
        // FFmpeg decodes escaped markup in WebVTT and displays it literally in SRT.
        captionFile(out, { rel: '', ext: '.vtt' }, cues)
        await encode(ctx, out, ['-i', video.abs, '-map', '0:V:0', '-map', '0:a:0?', '-vf', `pad=ceil(iw/2)*2:ceil(ih/2)*2,subtitles=captions.vtt:force_style='${style}'`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart'], dest)
      } else {
        publish(ctx.bot.id, out, [captionFile(out, dest, cues)])
      }
      return `Saved ${cues.length} ${cues.length === 1 ? 'caption' : 'captions'} to ${dest.rel}.`
    } finally {
      fs.rmSync(out, { recursive: true, force: true })
    }
  },
}

const mix: Tool = {
  name: 'video_mix_audio',
  description: 'Mix original sound, narration and looping music. Supply video for an MP4, or mix to WAV/M4A. Gains are linear (0 mutes, 1 unchanged). Music fades at both ends and ducks under speech by default. Duration follows video, otherwise narration plus start, otherwise music.',
  parameters: params({
    video: string, voiceover: string, music: string, output: string,
    originalGain: { ...number, description: 'Default 1' }, voiceGain: { ...number, description: 'Default 1' },
    musicGain: { ...number, description: 'Default 0.25' }, ducking: { type: 'boolean' },
    start: { ...number, description: 'Delay narration in seconds' }, fade: { ...number, description: 'Music fade in and out in seconds (default 0.5)' },
  }),
  run: async (a, ctx) => {
    const dest = destination(ctx, a.output, ['.mp4', '.wav', '.m4a'])
    if (dest.ext === '.mp4' && !a.video) throw new Error('Provide a video for an MP4 mix.')
    const start = bounded(a.start ?? 0, 0, 86400, 'start')
    const fade = bounded(a.fade ?? 0.5, 0, 60, 'fade')
    const inputs: string[] = []
    const filters: string[] = []
    const tracks: string[] = []
    let duration = 0
    let index = 0
    let copyVideo = false
    for (const [name, gain] of [
      ['video', bounded(a.originalGain ?? 1, 0, 4, 'originalGain')],
      ['voiceover', bounded(a.voiceGain ?? 1, 0, 4, 'voiceGain')],
      ['music', bounded(a.musicGain ?? 0.25, 0, 4, 'musicGain')],
    ] as const) {
      if (a[name] == null) continue
      const file = workspaceFile(ctx.bot.id, a[name])
      const info = await probe(file.rel, ctx)
      const length = durationOf(info)
      if (!Number.isFinite(length) || length <= 0) throw new Error(`Cannot determine the duration of ${file.rel}.`)
      if (name === 'video') {
        const picture = pictureOf(info)
        if (!picture) throw new Error(`${file.rel} has no picture.`)
        copyVideo = ['h264', 'hevc', 'av1'].includes(picture.codec_name ?? '')
      }
      if (name !== 'video' && !soundOf(info)) throw new Error(`${file.rel} has no audio.`)
      if (name === 'voiceover' && gain && duration && length + start > duration + 0.05) throw new Error(`Narration ends at ${(length + start).toFixed(2)} s, past the video (${duration} s). Extend the video or shorten the narration.`)
      duration ||= length + (name === 'voiceover' ? start : 0)
      if (name === 'music' && length < duration) inputs.push('-stream_loop', '-1')
      inputs.push('-i', file.abs)
      const stream = `[${index++}:a:0]`
      if (!gain || !soundOf(info)) continue
      // Fill any leading silence on the original timeline. Extra tracks start at the requested offset.
      const timing = name === 'video' ? 'aresample=48000:first_pts=0' : 'asetpts=PTS-STARTPTS'
      const effects = [timing, 'aformat=sample_rates=48000:channel_layouts=stereo', `volume=${gain}`]
      if (name === 'voiceover' && start) effects.push(`adelay=${Math.round(start * 1000)}:all=1`)
      effects.push('apad', `atrim=duration=${duration}`)
      if (name === 'music' && fade) {
        const d = Math.min(fade, duration / 2)
        effects.push(`afade=t=in:d=${d}`, `afade=t=out:st=${duration - d}:d=${d}`)
      }
      filters.push(`${stream}${effects.join(',')}[${name}]`)
      tracks.push(name)
    }
    if (!tracks.length) throw new Error('Choose at least one audible track.')
    if (a.ducking !== false && tracks.includes('music') && tracks.length > 1) {
      const key = tracks.includes('voiceover') ? 'voiceover' : 'video'
      filters.push(`[${key}]asplit=2[dialogue][key]`, '[music][key]sidechaincompress=threshold=0.025:ratio=8:attack=15:release=350[bed]')
      tracks[tracks.indexOf(key)] = 'dialogue'
      tracks[tracks.indexOf('music')] = 'bed'
    }
    filters.push(`${tracks.map((t) => `[${t}]`).join('')}amix=inputs=${tracks.length}:normalize=0,alimiter=limit=0.95:level=0:latency=1[mix]`)
    const args = [...inputs, '-filter_complex', filters.join(';')]
    if (dest.ext === '.mp4') {
      args.push('-map', '0:V:0', '-movflags', '+faststart', '-c:v', copyVideo ? 'copy' : 'libx264')
      if (!copyVideo) args.push('-pix_fmt', 'yuv420p', '-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2')
    }
    args.push('-map', '[mix]', '-ar', '48000', '-c:a', dest.ext === '.wav' ? 'pcm_s16le' : 'aac', '-t', String(duration))
    const out = runFolder()
    try {
      await encode(ctx, out, args, dest)
      return `Mixed ${dest.rel} (${duration.toFixed(2)} s).`
    } finally {
      fs.rmSync(out, { recursive: true, force: true })
    }
  },
}

export const productionTools = [captions, voiceover, mix]
