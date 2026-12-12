// Video Studio project tools. Each project is identified by its entry file, so a change
// to the default renderer affects only new projects. Both workers run in the same box.
import fs from 'node:fs'
import path from 'node:path'
import net from 'node:net'
import os from 'node:os'
import { BASE, emit } from '../config.ts'
import { powerSettings, superpowerDir } from '../superpowers.ts'
import type { Tool, ToolContext } from '../tools.ts'
import * as ws from '../workspace.ts'
import { clock, workspaceFile, workspaceOutput } from './editing.ts'
import { browserDir, browserIn, ensureKit, videoBackends, type Kit } from './kits.ts'
import { lastLines, madeIn, publish, readMade, runBoxed, runFolder } from './run.ts'

const MINUTE = 60_000
const LOOPBACK = path.join(import.meta.dirname, 'loopback.mjs')
const ENTRIES = ['src/index.ts', 'src/index.tsx', 'src/index.js', 'src/index.jsx']
const CODECS = ['h264', 'h265', 'vp9', 'prores', 'gif'] as const
const EXTENSIONS: Record<(typeof CODECS)[number], string> = { h264: '.mp4', h265: '.mp4', vp9: '.webm', prores: '.mov', gif: '.gif' }

const params = (properties: Record<string, unknown>, required: string[] = []) => ({ type: 'object', properties, required, additionalProperties: false })

/** A video project in the bot's workspace: its folder, and the file it starts from. */
function projectOf(botId: string, given: unknown): { abs: string; rel: string; entry: string; html: boolean } {
  const target = ws.resolve(botId, given)
  if (target.readOnly || !target.rel) throw new Error('Name the project’s folder in your workspace, such as files/videos/launch.')
  if (!fs.existsSync(target.abs) || !fs.statSync(target.abs).isDirectory()) throw new Error(`There is no project folder at ${target.rel}. Start one with video_new.`)
  const entry = ['index.html', ...ENTRIES].find((name) => fs.lstatSync(ws.resolve(botId, `${target.rel}/${name}`).abs, { throwIfNoEntry: false })?.isFile())
  if (!entry) throw new Error(`${target.rel} needs a HyperFrames index.html or a Remotion src/index.ts.`)
  return { abs: target.abs, rel: target.rel, entry: path.join(target.abs, entry), html: entry === 'index.html' }
}

/**
 * The Node to run the render with, and the folder of what it needs to read and load: this
 * server's own, which in the desktop app is Electron's helper run as Node, with the app's
 * frameworks.
 */
export function nodeProgram(given = process.execPath): { exe: string; read: string } {
  const exe = fs.realpathSync(given)
  const app = exe.indexOf('.app/Contents/')
  const read = app >= 0 ? exe.slice(0, app + 4) : process.platform === 'darwin' ? path.dirname(path.dirname(exe)) : path.dirname(exe)
  return { exe, read }
}

/**
 * A folder a render may read and load code from for its Node, unless it is the whole disk, the
 * home folder, or holds OpenKumi's data (a Node in ~/bin, say): then the Node alone.
 */
export function codeOf(node: { exe: string; read: string }): string[] {
  const real = (p: string) => (fs.existsSync(p) ? fs.realpathSync(p) : path.resolve(p))
  const folder = real(node.read)
  return folder === path.parse(folder).root || holds(folder, real(os.homedir())) || holds(folder, real(BASE)) ? [] : [folder]
}

/** Whether `child` is `parent` or inside it ("..state" in it is; ".." is not). */
export function holds(parent: string, child: string): boolean {
  const rel = path.relative(parent, child)
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel))
}

/** A port of this computer free on every address of both kinds (IPv6 and IPv4), for a render's page server or browser. */
function freePort(host = '::'): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = net.createServer()
    probe.once('error', (e) => (host === '::' ? freePort('127.0.0.1').then(resolve, reject) : reject(e)))
    probe.listen(0, host, () => {
      const { port } = probe.address() as net.AddressInfo
      probe.close(() => resolve(port))
    })
  })
}

interface Said {
  type: 'done' | 'error'
  message?: string
  composition?: { id: string; width: number; height: number; fps: number; durationInFrames: number }
  output?: string
  stills?: { frame: number; file: string }[]
}

/** Runs the render script on a job, boxed in, and gives what it said when it was done. */
async function render(job: Record<string, unknown>, project: string, ctx: ToolContext, out: string, timeoutMs: number): Promise<Said> {
  const backend = job.html ? 'hyperframes' : 'remotion'
  const worker = path.join(import.meta.dirname, `${backend}-render.mjs`)
  const kit = await ensureKit(backend)
  const ffmpeg = job.html ? await ensureKit('ffmpeg') : undefined
  const node = nodeProgram()
  const browser = browserIn(browserDir)
  const file = path.join(out, 'job.json')
  let said: Said | undefined
  const ran = await runBoxed(node.exe, [worker, file], {
    // The two ports it talks on, its page server's and its browser's, the only ones of this computer it reaches: chosen once it has its turn.
    box: async () => {
      const port = await freePort()
      let devtools = await freePort()
      while (devtools === port) devtools = await freePort()
      fs.writeFileSync(file, JSON.stringify({ ...job, kit, project, browser, out, port, devtools, ffmpeg }))
      return { read: [project, kit, worker, LOOPBACK], write: [out], run: [node.exe, browserDir, ...(ffmpeg ? [ffmpeg] : [kit])], code: codeOf(node), network: { loopback: [port, devtools] }, closed: [BASE] }
    },
    render: true,
    cwd: out,
    env: { HOME: out, TMPDIR: out, LANG: 'en_US.UTF-8', ELECTRON_RUN_AS_NODE: '1' },
    signal: ctx.signal,
    timeoutMs,
    onLine: (line) => {
      try {
        const message = JSON.parse(line) as Said
        if (message.type === 'done' || message.type === 'error') said = message
      } catch {
        // Something the kit printed for itself.
      }
    },
  })
  if (ran.timedOut) throw new Error(`The render ran for ${Math.round(timeoutMs / MINUTE)} minutes without finishing, and was stopped. Render a part with frames, or a draft.`)
  if (said?.type === 'error') throw new Error(`The render failed:\n${tidy(said.message ?? '', out, kit, project)}`)
  if (said?.type === 'done' && job.html && ran.code === 0) return { type: 'done', output: madeIn(out, path.join(out, 'video.mp4')) }
  if (said?.type !== 'done' || !said.composition) throw new Error(`The render stopped before it was done:\n${tidy(lastLines(ran.stderr, 15), out, kit, project) || `it ended with ${ran.code}`}`)
  // What the render says it made is checked, not believed: the files are its own, and the names and numbers are ones the server writes.
  const c = said.composition
  return {
    ...said,
    composition: { id: String(c.id).replace(/[^\w-]/g, '_'), width: Number(c.width) || 0, height: Number(c.height) || 0, fps: Number(c.fps) || 30, durationInFrames: Number(c.durationInFrames) || 0 },
    ...(said.output ? { output: madeIn(out, said.output) } : {}),
    stills: (Array.isArray(said.stills) ? said.stills : []).slice(0, 4).map((s) => ({ frame: Math.max(0, Math.floor(Number(s.frame) || 0)), file: madeIn(out, s.file) })),
  }
}

/** An error as the bot reads it: its own paths as it knows them, and without the kit's long ones. */
function tidy(message: string, out: string, kit: string, project: string): string {
  return message
    .split('\n')
    .filter((line) => !/^\s+at .*node_modules/.test(line))
    .slice(0, 20)
    .join('\n')
    .replaceAll(project + path.sep, '')
    .replaceAll(kit + path.sep, '')
    .replaceAll(out + path.sep, '')
}

const frameList = (value: unknown): number[] | undefined => {
  if (value == null) return undefined
  const list = (Array.isArray(value) ? value : [value]).map(Number)
  if (!list.length || list.length > 4 || list.some((n) => !Number.isInteger(n) || n < 0)) throw new Error('Give one to four frame numbers, counting from 0.')
  return [...new Set(list)]
}

const propsOf = (value: unknown): Record<string, unknown> => {
  if (value == null || value === '') return {}
  const props = typeof value === 'string' ? JSON.parse(value) : value
  if (typeof props !== 'object' || Array.isArray(props)) throw new Error('props is an object, such as {"title": "Hello"}.')
  if (JSON.stringify(props).length > 200_000) throw new Error('props is too large: put large things in the project’s public/ folder.')
  return props as Record<string, unknown>
}

const seenNote = (ctx: ToolContext) =>
  ctx.seesPictures ? 'They are in the pictures that come with this answer.' : 'You cannot be shown pictures here; show_files shows them to the user.'

/** Shows the model what was rendered, as pictures with the answer. */
function showStills(out: string, stills: { file: string }[], ctx: ToolContext) {
  for (const still of stills) ctx.picture?.({ data: readMade(out, still.file).toString('base64'), mimeType: 'image/jpeg' })
}

const videoNew: Tool = {
  name: 'video_new',
  description: 'Start a video project. Omit backend for the saved default. If the user names a renderer, select it just for this project. Remotion uses React, HyperFrames uses HTML and CSS. Edit the starter, video_import assets and video_render a draft.',
  parameters: params({
    folder: { type: 'string', description: 'New project folder, e.g. files/videos/launch' },
    backend: { type: 'string', enum: ['remotion', 'hyperframes'] },
  }, ['folder']),
  run: (a, ctx) => {
    const target = ws.resolve(ctx.bot.id, a.folder)
    if (target.readOnly || !target.rel) throw new Error('Name a new folder in your workspace, such as files/videos/launch.')
    if (fs.existsSync(target.abs) && fs.readdirSync(target.abs).length) throw new Error(`${target.rel} is not empty: name a new folder.`)
    const backend = a.backend ?? powerSettings(ctx.bot.id, 'video-studio').videoBackend
    if (!videoBackends().includes(backend)) throw new Error(`Choose an available renderer: ${videoBackends().join(', ')}.`)
    const html = backend === 'hyperframes'
    const studio = superpowerDir('video-studio')
    const starter = path.join(studio, html ? 'hyperframes' : 'starter')
    fs.cpSync(starter, target.abs, { recursive: true })
    if (html) fs.copyFileSync(path.join(studio, 'starter/plan.md'), path.join(target.abs, 'plan.md'))
    emit({ type: 'files.changed', botId: ctx.bot.id })
    if (html) return `Made the HyperFrames project ${target.rel}. Plan the shots in plan.md, edit index.html and use video_import for assets in public/.`
    const files = (fs.readdirSync(target.abs, { recursive: true }) as string[]).filter((f) => fs.statSync(path.join(target.abs, f)).isFile()).map((f) => f.split(path.sep).join('/')).sort()
    return `Made the project ${target.rel}: ${files.join(', ')}. Plan the shots in plan.md, edit src/Scene.tsx and src/Root.tsx and use video_import to copy assets into public/.`
  },
}

const videoImport: Tool = {
  name: 'video_import',
  description:
    'Copy a clip, picture, sound or font from your workspace into a video project’s public/ folder. Keeps the original and ' +
    'gives the copy a free name. Returns the reference to use in the scene. No rendering or encoding.',
  parameters: params(
    {
      project: { type: 'string', description: 'The project folder, e.g. files/videos/launch' },
      path: { type: 'string', description: 'The asset in your workspace, e.g. files/inbox/demo.mov' },
    },
    ['project', 'path'],
  ),
  run: async (a, ctx) => {
    const botId = ctx.bot.id
    const project = projectOf(botId, a.project)
    const source = workspaceFile(botId, a.path)
    if (!fs.lstatSync(source.abs).isFile()) throw new Error('Choose a regular file in your workspace.')
    const folder = `${project.rel}/public`
    const existing = fs.lstatSync(ws.resolve(botId, folder).abs, { throwIfNoEntry: false })
    if (existing && !existing.isDirectory()) throw new Error('The project needs a public/ folder of its own.')
    const dest = ws.incoming(botId, path.basename(source.rel), folder)
    await fs.promises.copyFile(source.abs, ws.resolve(botId, dest).abs, fs.constants.COPYFILE_EXCL | fs.constants.COPYFILE_FICLONE)
    emit({ type: 'files.changed', botId })
    if (project.html) return `Copied to ${dest}. Use public/${encodeURIComponent(path.basename(dest))} in index.html.`
    return `Copied to ${dest}. Use staticFile(${JSON.stringify(path.basename(dest))}).`
  },
}

const remotionStill: Tool = {
  name: 'remotion_still',
  description:
    'Render one to four frames of a composition of a Remotion project in your workspace, and look at them, before you render the ' +
    'whole video: it is quick, and shows text that runs off the edge, things in the wrong place or a scene that is blank. The frames ' +
    'are saved in the project’s out/ folder.',
  parameters: params(
    {
      project: { type: 'string', description: 'The project’s folder, e.g. files/videos/launch' },
      composition: { type: 'string', description: 'The composition’s id, as in its <Composition id=…>, e.g. Short' },
      frames: { type: 'array', items: { type: 'integer' }, description: 'Which frames, counting from 0 (default the middle one)' },
      props: { type: 'object', description: 'Props for the composition, in place of its defaultProps' },
    },
    ['project', 'composition'],
  ),
  run: async (a, ctx) => {
    const project = projectOf(ctx.bot.id, a.project)
    if (project.html) throw new Error('For HyperFrames, use video_render with draft and inspect with look_at_video.')
    const out = runFolder()
    try {
      const said = await render({ mode: 'still', entry: project.entry, composition: String(a.composition ?? ''), frames: frameList(a.frames), props: propsOf(a.props), scale: 1 }, project.abs, ctx, out, 5 * MINUTE)
      const c = said.composition!
      const stills = said.stills ?? []
      showStills(out, stills, ctx)
      const saved = stills.map((s) => `${project.rel}/out/${c.id}-${s.frame}.jpg`)
      publish(ctx.bot.id, out, stills.map((s, i) => ({ from: s.file, to: saved[i] })))
      return `${c.id}: ${c.width}×${c.height}, ${c.fps} fps, ${c.durationInFrames} frames (${clock(c.durationInFrames / c.fps)}). Frame${stills.length > 1 ? 's' : ''} ${stills.map((s) => s.frame).join(', ')}, saved as ${saved.join(', ')}. ${seenNote(ctx)}`
    } finally {
      fs.rmSync(out, { recursive: true, force: true })
    }
  },
}

const videoRender: Tool = {
  name: 'video_render',
  description: 'Render a project using its own renderer. HyperFrames uses index.html and exports MP4 at 30 fps. For Remotion give a composition and optionally codec, props or frames. Use draft to preview and look_at_video to check the output. Local assets only.',
  parameters: params(
    {
      project: { type: 'string', description: 'The project’s folder, e.g. files/videos/launch' },
      composition: { type: 'string', description: 'The composition’s id, e.g. Short' },
      output: { type: 'string', description: 'Where the video goes, by path in your workspace (default the project’s out/<composition>.mp4)' },
      codec: { type: 'string', enum: [...CODECS], description: 'h264 (MP4, the default), h265 (MP4), vp9 (WebM), prores (MOV, for editing elsewhere) or gif' },
      draft: { type: 'boolean', description: 'Preview quality, half size for Remotion' },
      frames: { type: 'array', items: { type: 'integer' }, description: 'Only these frames: [first, last], counting from 0' },
      props: { type: 'object', description: 'Props for the composition, in place of its defaultProps' },
    },
    ['project'],
  ),
  run: async (a, ctx) => {
    const project = projectOf(ctx.bot.id, a.project)
    if (project.html) {
      if (a.props != null || a.frames != null || a.composition != null || (a.codec != null && a.codec !== 'h264')) throw new Error('For HyperFrames, edit index.html and give only project, output and draft.')
      const output = workspaceOutput(ctx.bot.id, a.output ?? `${project.rel}/out/video${a.draft ? '-draft' : ''}.mp4`)
      if (!/\.mp4$/i.test(output.rel)) throw new Error('Choose an .mp4 output for HyperFrames.')
      const out = runFolder()
      try {
        const said = await render({ html: true, draft: !!a.draft }, project.abs, ctx, out, 25 * MINUTE)
        publish(ctx.bot.id, out, [{ from: said.output!, to: output.rel }])
        return `Rendered ${output.rel} with HyperFrames${a.draft ? ' (draft)' : ''}. Check frames with look_at_video.`
      } finally {
        fs.rmSync(out, { recursive: true, force: true })
      }
    }
    if (!a.composition) throw new Error('Give the Remotion composition id, such as Short or Wide.')
    const codec = (a.codec ?? 'h264') as (typeof CODECS)[number]
    if (!CODECS.includes(codec)) throw new Error(`The codec is one of ${CODECS.join(', ')}.`)
    const composition = String(a.composition ?? '')
    const output = workspaceOutput(ctx.bot.id, a.output ?? `${project.rel}/out/${composition}${a.draft ? '-draft' : ''}${EXTENSIONS[codec]}`)
    let range: [number, number] | undefined
    if (a.frames != null) {
      const given = Array.isArray(a.frames) ? a.frames.map(Number) : []
      if (given.length !== 2 || given.some((n) => !Number.isInteger(n) || n < 0) || given[1] < given[0]) throw new Error('frames is [first, last], counting from 0.')
      range = [given[0], given[1]]
    }
    const out = runFolder()
    try {
      const started = Date.now()
      const said = await render({ mode: 'video', entry: project.entry, composition, props: propsOf(a.props), codec, draft: !!a.draft, scale: a.draft ? 0.5 : 1, range, look: 4 }, project.abs, ctx, out, 25 * MINUTE)
      const c = said.composition!
      const stills = said.stills ?? []
      showStills(out, stills, ctx)
      if (!said.output) throw new Error('The render finished without a video.')
      publish(ctx.bot.id, out, [{ from: said.output, to: output.rel }])
      const frames = range ? range[1] - range[0] + 1 : c.durationInFrames
      const size = a.draft ? `${Math.round(c.width / 2)}×${Math.round(c.height / 2)}` : `${c.width}×${c.height}`
      return (
        `Rendered ${output.rel}${a.draft ? ' (a draft, at half the size)' : ''}: ${size}, ${clock(frames / c.fps)}, ` +
        `${(fs.statSync(output.abs).size / 1e6).toFixed(1)} MB, in ${Math.round((Date.now() - started) / 1000)} s. ` +
        `Frames ${stills.map((s) => s.frame).join(', ')} of it: ${seenNote(ctx)}`
      )
    } finally {
      fs.rmSync(out, { recursive: true, force: true })
    }
  },
}

export function projectTools(available: Kit[]): Tool[] {
  return [videoNew, videoImport, ...(available.includes('remotion') ? [remotionStill] : []), videoRender]
}
