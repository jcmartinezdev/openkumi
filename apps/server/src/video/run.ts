// Running one boxed program for a bot's tool (sandbox.ts): in a folder of its own, which is the
// only place it can write and which is cleared after; two at a time on this computer, since each
// takes every core it can; stopped when the bot's turn is, or when it runs too long.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { HOME } from '../config.ts'
import { type Box, boxed } from './sandbox.ts'

const AT_ONCE = 2
let running = 0
const queue: (() => void)[] = []

/** Waits for a turn to run, unless the call is stopped first. */
async function slot(signal: AbortSignal): Promise<() => void> {
  if (running >= AT_ONCE) {
    await new Promise<void>((resolve, reject) => {
      const go = () => {
        signal.removeEventListener('abort', stop)
        resolve()
      }
      const stop = () => {
        queue.splice(queue.indexOf(go), 1)
        reject(new Error('stopped'))
      }
      queue.push(go)
      signal.addEventListener('abort', stop, { once: true })
    })
  }
  running++
  let freed = false
  return () => {
    if (freed) return
    freed = true
    running--
    queue.shift()?.()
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
  options: { box: Box; cwd: string; env?: Record<string, string>; signal: AbortSignal; timeoutMs: number; onLine?: (line: string) => void },
): Promise<Ran> {
  const free = await slot(options.signal)
  try {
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
        if (pending && options.onLine) options.onLine(pending)
        if (options.signal.aborted) reject(new Error('stopped'))
        else resolve({ code, stdout, stderr, timedOut })
      })
    })
  } finally {
    free()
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
