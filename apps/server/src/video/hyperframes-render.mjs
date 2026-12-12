// Run the pinned producer in a child with read-only project access. Puppeteer uses a
// pipe. HyperFrames' local page server must use one of the sandbox's assigned ports.
import './loopback.mjs'
import childProcess from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const job = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))
if (process.platform === 'darwin') {
  setInterval(() => {
    if (process.ppid === 1) process.kill(-process.pid, 'SIGKILL')
  }, 1000).unref()
}
const ports = [job.port, job.devtools]
const listen = net.Server.prototype.listen
net.Server.prototype.listen = function (...args) {
  if (args[0] === 0 || args[0]?.port === 0) {
    const port = ports.shift()
    if (!port) throw new Error('No more local ports in this render.')
    this.once('close', () => ports.push(port))
    args[0] = args[0] === 0 ? port : { ...args[0], port }
  }
  return listen.apply(this, args)
}

// Keep all children in the run's process group, including on cancellation.
const spawn = childProcess.spawn
childProcess.spawn = function (command, args, options) {
  if (command === job.browser) {
    // As in Remotion, keep the page from opening WebRTC sockets on network interfaces.
    args = [...args, '--force-webrtc-ip-handling-policy=disable_non_proxied_udp', '--webrtc-ip-handling-policy=disable_non_proxied_udp']
    if (process.platform === 'darwin') args.push('--single-process', '--disable-gpu-compositing')
  }
  return spawn.call(this, command, args, options && { ...options, detached: false })
}
syncBuiltinESMExports()

try {
  process.env.PRODUCER_HEADLESS_SHELL_PATH = job.browser
  process.env.HYPERFRAMES_FFMPEG_PATH = path.join(job.ffmpeg, 'ffmpeg')
  process.env.HYPERFRAMES_FFPROBE_PATH = path.join(job.ffmpeg, 'ffprobe')
  const producer = path.join(job.kit, 'node_modules/@hyperframes/producer/dist/index.js')
  const { createRenderJob, executeRenderJob } = await import(pathToFileURL(producer).href)
  const render = createRenderJob({ fps: 30, workers: 1, quality: job.draft ? 'draft' : 'standard', format: 'mp4' })
  await executeRenderJob(render, job.project, path.join(job.out, 'video.mp4'))
  console.log(JSON.stringify({ type: 'done' }))
} catch (error) {
  console.log(JSON.stringify({ type: 'error', message: error.stack || String(error) }))
  process.exitCode = 1
}
