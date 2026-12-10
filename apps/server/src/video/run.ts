// Running one boxed program for a bot's tool (sandbox.ts): in a folder of its own, which is the
// only place it can write and which is cleared after; two at a time on this computer, since each
// takes every core it can, and one render at a time on the computer, whoever's server it is, so
// that no render can reach another's page;
// stopped when the bot's turn is, or when it runs too long. What it made reaches the workspace
// only through publish(), which takes nothing on the run's word.
import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { HOME, TOOLS, emit } from '../config.ts'
import * as ws from '../workspace.ts'
import { type Box, boxed } from './sandbox.ts'

/** Turns to run, `size` at a time, taken in order. */
class Turns {
  private running = 0
  private readonly waiting: (() => void)[] = []
  private readonly size: number
  constructor(size: number) {
    this.size = size
  }

  /** Waits for a turn, unless the call is stopped first; gives what ends it. A turn that ends goes straight to the next in line. */
  async take(signal: AbortSignal): Promise<() => void> {
    if (signal.aborted) throw new Error('stopped')
    if (this.running < this.size) this.running++
    else {
      await new Promise<void>((resolve, reject) => {
        const go = () => {
          signal.removeEventListener('abort', stop)
          resolve()
        }
        const stop = () => {
          this.waiting.splice(this.waiting.indexOf(go), 1)
          reject(new Error('stopped'))
        }
        this.waiting.push(go)
        signal.addEventListener('abort', stop, { once: true })
      })
    }
    let freed = false
    return () => {
      if (freed) return
      freed = true
      const next = this.waiting.shift()
      if (next) next()
      else this.running--
    }
  }
}

const programs = new Turns(2)

/** Whether a process is still there. */
const alive = (pid: number) => {
  try {
    process.kill(pid, 0)
    return true
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM'
  }
}

/**
 * The computer's one turn to render, held in a file beside the programs, since every person's
 * server here renders: a render can reach the computer's own addresses, so no two run at once.
 * A turn whose server is gone is free.
 */
async function renderTurn(signal: AbortSignal): Promise<() => void> {
  const file = path.join(TOOLS, '.render-turn')
  fs.mkdirSync(TOOLS, { recursive: true })
  for (;;) {
    if (signal.aborted) throw new Error('stopped')
    try {
      fs.writeFileSync(file, String(process.pid), { flag: 'wx' })
      return () => {
        try {
          if (fs.readFileSync(file, 'utf8') === String(process.pid)) fs.rmSync(file)
        } catch {
          // Already gone.
        }
      }
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
    }
    let holder = 0
    try {
      holder = Number(fs.readFileSync(file, 'utf8'))
    } catch {
      continue
    }
    if (!holder || (holder !== process.pid && !alive(holder))) {
      fs.rmSync(file, { force: true })
      continue
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
}

/** A folder for one run, the only one its program can write to. Those a server that stopped left behind are cleared. */
export function runFolder(): string {
  const root = path.join(HOME, 'tmp')
  fs.mkdirSync(root, { recursive: true })
  for (const name of fs.readdirSync(root)) {
    const at = path.join(root, name)
    if (name.startsWith('video-') && Date.now() - fs.statSync(at).mtimeMs > 24 * 3600_000) fs.rmSync(at, { recursive: true, force: true })
  }
  return fs.mkdtempSync(path.join(root, 'video-'))
}

export interface Ran {
  code: number | null
  stdout: string
  /** The end of what it wrote to its error output, where programs say what went wrong. */
  stderr: string
  timedOut: boolean
}

/**
 * Runs `command` boxed in. `onLine` is given each line it writes to its output as it comes.
 * Throws only when it is stopped; how it ended otherwise is in what it gives.
 */
export async function runBoxed(
  command: string,
  args: string[],
  options: { box: Box; cwd: string; env?: Record<string, string>; signal: AbortSignal; timeoutMs: number; onLine?: (line: string) => void; render?: boolean },
): Promise<Ran> {
  const alone = options.render ? await renderTurn(options.signal) : () => {}
  let free = () => {}
  try {
    free = await programs.take(options.signal)
    // Stopped while it waited for its turn: it does not start at all.
    if (options.signal.aborted) throw new Error('stopped')
    const start = boxed(command, args, options.box, options.cwd, options.env)
    return await new Promise<Ran>((resolve, reject) => {
      // Its own process group, so that what it starts (a render's browser) stops with it.
      const child = spawn(start.command, start.args, { cwd: options.cwd, env: start.env, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' })
      let stdout = ''
      let stderr = ''
      let pending = ''
      let timedOut = false
      const kill = () => {
        try {
          if (child.pid) process.kill(-child.pid, 'SIGKILL')
        } catch {
          child.kill('SIGKILL')
        }
      }
      const timer = setTimeout(() => {
        timedOut = true
        kill()
      }, options.timeoutMs)
      const stop = () => kill()
      options.signal.addEventListener('abort', stop, { once: true })
      child.stdout.on('data', (chunk: Buffer) => {
        const text = chunk.toString()
        if (stdout.length < 4_000_000) stdout += text
        if (!options.onLine) return
        pending += text
        const lines = pending.split('\n')
        pending = lines.pop() ?? ''
        for (const line of lines) options.onLine(line)
      })
      child.stderr.on('data', (chunk: Buffer) => {
        stderr = (stderr + chunk.toString()).slice(-64_000)
      })
      child.on('error', (e) => {
        clearTimeout(timer)
        options.signal.removeEventListener('abort', stop)
        reject(e)
      })
      child.on('close', (code) => {
        clearTimeout(timer)
        options.signal.removeEventListener('abort', stop)
        // Whatever it started goes with it, so nothing of it is still at work when what it made is taken.
        kill()
        if (pending && options.onLine) options.onLine(pending)
        if (options.signal.aborted) reject(new Error('stopped'))
        else resolve({ code, stdout, stderr, timedOut })
      })
    })
  } finally {
    free()
    alone()
  }
}

/** The last lines of what a program said, without the ones that only say how far it got. */
export const lastLines = (text: string, count = 25) =>
  text
    .split(/\r?\n|\r/)
    .filter((line) => line.trim() && !/^frame=|^size=|^\s*Progress/.test(line))
    .slice(-count)
    .join('\n')

/**
 * A file a run made, as the server may take it: one directly in the run's folder, a file of its
 * own, neither a link nor a second name for a file elsewhere. What a run says it made is never
 * taken on its word, since the bot's code ran in it.
 */
export function madeIn(out: string, file: string): string {
  const at = path.resolve(file)
  const stat = fs.lstatSync(at, { throwIfNoEntry: false })
  if (path.dirname(at) !== path.resolve(out) || !stat?.isFile() || stat.nlink !== 1) throw new Error('The run did not make the file it said it made.')
  return at
}

/** Whether what is open is a file of its own: not a folder or a device, and no second name for a file elsewhere. */
const ownFile = (fd: number) => {
  const stat = fs.fstatSync(fd)
  return stat.isFile() && stat.nlink === 1
}

/** What is in a file a run made, read without following a link put in its place. */
export function readMade(out: string, file: string): Buffer {
  const fd = fs.openSync(madeIn(out, file), fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW)
  try {
    if (!ownFile(fd)) throw new Error('The run did not make the file it said it made.')
    return fs.readFileSync(fd)
  } finally {
    fs.closeSync(fd)
  }
}

/**
 * Puts files a run made where the bot said in its workspace: each place is checked as every path
 * of the bot's is (no "..", no link leading out), and each file is moved in under a name of its
 * own beside it, looked at there, and only then given its name. A file the run swapped for a link,
 * or for another name of a file elsewhere, is thrown away instead.
 */
export function publish(botId: string, out: string, files: { from: string; to: string }[]) {
  for (const { from, to } of files) {
    const source = madeIn(out, from)
    const target = ws.resolve(botId, to)
    if (target.readOnly || !target.rel) throw new Error(`${to} is not a place in your workspace.`)
    fs.mkdirSync(path.dirname(target.abs), { recursive: true })
    const partial = path.join(ws.resolve(botId, path.posix.dirname(target.rel)).abs, `.made-${crypto.randomBytes(6).toString('hex')}`)
    try {
      fs.renameSync(source, partial)
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EXDEV') throw e
      // Another disk: copied from what is open, a piece at a time, into a file made new for it.
      const fd = fs.openSync(source, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW)
      const into = fs.openSync(partial, 'wx')
      try {
        if (!ownFile(fd)) throw new Error('The run did not make the file it said it made.')
        const piece = Buffer.alloc(1 << 20)
        for (let read: number; (read = fs.readSync(fd, piece, 0, piece.length, null)) > 0; ) fs.writeSync(into, piece, 0, read)
      } finally {
        fs.closeSync(fd)
        fs.closeSync(into)
      }
    }
    const stat = fs.lstatSync(partial)
    if (!stat.isFile() || stat.nlink !== 1) {
      fs.rmSync(partial, { force: true })
      throw new Error('The run did not make the file it said it made.')
    }
    fs.renameSync(partial, target.abs)
  }
  if (files.length) emit({ type: 'files.changed', botId })
}
