// Renders a bot's Remotion project, boxed in (see remotion.ts and sandbox.ts): run with Node,
// given a job as a JSON file, and saying how it goes as lines of JSON on its output. It reads the
// project and the Remotion kit, and writes only into its run's folder, which the server then
// empties into the bot's workspace. The project's code runs in the browser Remotion renders in.
//
//   job: { kit, project, entry, composition, props, mode: 'still' | 'video', frames, scale,
//          codec, range, look, browser, out, port, devtools }
//
// It talks on two ports of this computer, which the server chose and its box allows: the page
// server's (`port`) and the browser's own (`devtools`).
// Before anything listens: every server here listens on this computer's loopback alone.
import './loopback.mjs'
import childProcess from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'

const job = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))

// The browser listens for the renderer on the port the server chose, one of the two its box lets
// it talk on. Remotion asks the browser for any free port and will not let that be changed, so
// its request is changed as the browser is started. And what it starts stays in this run's process
// group, which the server ends whenever the run ends, rather than leading a group of its own.
const spawn = childProcess.spawn
childProcess.spawn = function (command, args, options) {
  const given = Array.isArray(args) ? args.map((arg) => (arg === '--remote-debugging-port=0' ? `--remote-debugging-port=${job.devtools}` : arg)) : args
  return spawn.call(this, command, given, options && typeof options === 'object' ? { ...options, detached: false } : options)
}

// A run whose server is gone ends, with all it started. (On Linux its box does this already.)
if (process.platform === 'darwin') {
  setInterval(() => {
    if (process.ppid === 1) process.kill(-process.pid, 'SIGKILL')
  }, 1000).unref()
}
const require = createRequire(path.join(job.kit, 'package.json'))
const { bundle } = require('@remotion/bundler')
const { getCompositions, openBrowser, renderMedia, renderStill, selectComposition } = require('@remotion/renderer')

const say = (message) => process.stdout.write(JSON.stringify(message) + '\n')
const modules = path.join(job.kit, 'node_modules')

/**
 * The project's files are bundled as they are, never run here: a request that names a loader
 * ("!!./run-me.js!./data.txt") is refused, and loaders come from the kit alone. The project's
 * code runs in the browser only.
 */
const filesOnly = {
  apply(compiler) {
    compiler.hooks.normalModuleFactory.tap('OpenKumi', (factory) => {
      factory.hooks.beforeResolve.tap('OpenKumi', (data) => {
        if (String(data.request).includes('!')) throw new Error(`"${data.request}" names a loader; a project imports files and packages only.`)
      })
    })
  },
}
const EXTENSIONS = { h264: 'mp4', h265: 'mp4', vp9: 'webm', prores: 'mov', gif: 'gif' }

/** The frames to show of a composition: `count` of them, spread over it, never its very first and last. */
const spread = (count, from, to) => [...new Set(Array.from({ length: count }, (_, i) => Math.min(to, Math.max(from, Math.floor(from + ((i + 0.5) * (to - from + 1)) / count)))))]

let browser
try {
  const serveUrl = await bundle({
    entryPoint: job.entry,
    rootDir: job.project,
    publicDir: path.join(job.project, 'public'),
    outDir: path.join(job.out, 'bundle'),
    enableCaching: false,
    // Packages come from the kit and nowhere else: the project's own files, and what the kit has.
    webpackOverride: (config) => ({
      ...config,
      resolve: { ...config.resolve, modules: [modules] },
      resolveLoader: { ...config.resolveLoader, modules: [modules] },
      plugins: [...(config.plugins ?? []), filesOnly],
    }),
  })
  browser = await openBrowser('chrome', {
    browserExecutable: job.browser,
    logLevel: 'error',
    chromiumOptions: {
      flags: {
        // The page opens no network sockets of its own (WebRTC), which would listen on the computer's network addresses.
        'force-webrtc-ip-handling-policy': 'disable_non_proxied_udp',
        'webrtc-ip-handling-policy': 'disable_non_proxied_udp',
      },
    },
  })
  const inputProps = job.props ?? {}
  const port = job.port
  const found = await getCompositions(serveUrl, { inputProps, puppeteerInstance: browser, browserExecutable: job.browser, logLevel: 'error', port })
  if (!found.some((c) => c.id === job.composition)) {
    throw new Error(`There is no composition "${job.composition}" in the project. It has: ${found.map((c) => c.id).join(', ') || 'none'}.`)
  }
  const composition = await selectComposition({ serveUrl, id: job.composition, inputProps, puppeteerInstance: browser, browserExecutable: job.browser, logLevel: 'error', port })
  const last = composition.durationInFrames - 1
  const stills = async (frames, scale, name) => {
    const made = []
    for (const frame of frames) {
      if (frame < 0 || frame > last) throw new Error(`Frame ${frame} is not in "${composition.id}", whose frames are 0 to ${last}.`)
      const output = path.join(job.out, `${name}-${frame}.jpg`)
      await renderStill({ composition, serveUrl, output, frame, imageFormat: 'jpeg', jpegQuality: 85, scale, inputProps, puppeteerInstance: browser, browserExecutable: job.browser, logLevel: 'error', port })
      made.push({ frame, file: output })
    }
    return made
  }
  const about = { id: composition.id, width: composition.width, height: composition.height, fps: composition.fps, durationInFrames: composition.durationInFrames }
  if (job.mode === 'still') {
    const frames = job.frames?.length ? job.frames : [Math.floor(last / 2)]
    say({ type: 'done', composition: about, stills: await stills(frames, job.scale, 'still') })
  } else {
    const range = job.range ?? null
    const output = path.join(job.out, `${composition.id}.${EXTENSIONS[job.codec] ?? 'mp4'}`)
    await renderMedia({
      composition,
      serveUrl,
      codec: job.codec,
      outputLocation: output,
      inputProps,
      puppeteerInstance: browser,
      browserExecutable: job.browser,
      scale: job.scale,
      frameRange: range,
      x264Preset: job.draft ? 'veryfast' : undefined,
      logLevel: 'error',
      port,
    })
    const [from, to] = range ?? [0, last]
    const looks = job.look ? await stills(spread(job.look, from, to), Math.min(job.scale, 0.5), 'look') : []
    say({ type: 'done', composition: about, output, stills: looks })
  }
} catch (e) {
  say({ type: 'error', message: String(e?.stack ?? e?.message ?? e) })
  process.exitCode = 1
} finally {
  await browser?.close({ silent: true }).catch(() => {})
}
