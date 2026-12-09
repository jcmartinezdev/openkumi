// The box a program OpenKumi runs for a bot (ffmpeg, a Remotion render) runs in. A bot has no
// shell, but these programs do what their arguments and files say, and those come from the bot:
// ffmpeg can read any file it is pointed at, fetch and send over the network, and write anywhere;
// a render runs the bot's own code in a browser. So the operating system holds each one in:
//
//   - it reads only the folders it is given (the bot's workspace, the program itself) and the
//     system's own files, never the rest of the home folder, other disks or other programs' temp;
//   - it writes only to the one folder of its run, which the server empties into the workspace;
//   - it reaches no network, or for a render only this computer itself, where its browser and its
//     page server talk to each other. OpenKumi's own server there asks every caller for its key;
//   - nothing it starts gets out: on macOS it starts no program but the ones it is given and
//     sends no Apple Events; on Linux whatever it starts is in the same box.
//
// On macOS that is sandbox-exec with a profile made for the run; on Linux, bubblewrap. Elsewhere
// there is no box yet, and then nothing runs: problem() says why.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export interface Box {
  /** Folders (and files) the program may read, besides the system's own. */
  read: string[]
  /** Folders it may write to, which it may read too. */
  write: string[]
  /** Programs it may start, itself among them: files, or folders holding them. */
  run: string[]
  /** No network at all, or only this computer's own addresses. */
  network: 'none' | 'loopback'
}

const SANDBOX_EXEC = '/usr/bin/sandbox-exec'

/** A path as it really is, links followed, so the box holds what the program will really open. One not there yet is taken as written. */
function real(p: string): string {
  try {
    return fs.realpathSync(p)
  } catch {
    return path.resolve(p)
  }
}

let probed: { problem: string | null } | undefined
let bwrap: string | undefined

/** Where bubblewrap is, when it is installed. */
function findBwrap(): string | undefined {
  for (const dir of (process.env.PATH ?? '').split(path.delimiter).concat(['/usr/bin', '/usr/local/bin', '/bin'])) {
    const at = path.join(dir, 'bwrap')
    try {
      fs.accessSync(at, fs.constants.X_OK)
      return at
    } catch {
      // Not here.
    }
  }
  return undefined
}

/**
 * Why programs cannot be boxed in on this computer, or null when they can. Checked once, by
 * making a box and running something in it: bubblewrap can be installed and still be refused
 * by the system (Ubuntu limits what programs may set one up).
 */
export function problem(): string | null {
  if (probed) return probed.problem
  let found: string | null = null
  if (process.platform === 'darwin') {
    if (!fs.existsSync(SANDBOX_EXEC)) found = 'macOS’s sandbox (sandbox-exec) is missing on this computer.'
    else {
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-box-'))
      try {
        const { command, args, env } = boxed('/usr/bin/true', [], { read: [], write: [tmp], run: ['/usr/bin/true'], network: 'none' })
        execFileSync(command, args, { cwd: tmp, env, stdio: 'ignore', timeout: 10_000 })
      } catch (e) {
        found = `macOS would not start a program in its sandbox (${(e as Error).message.split('\n')[0]}).`
      } finally {
        fs.rmSync(tmp, { recursive: true, force: true })
      }
    }
  } else if (process.platform === 'linux') {
    bwrap = findBwrap()
    if (!bwrap) found = 'It needs bubblewrap, which boxes the programs in: install it (on Ubuntu and Debian: sudo apt install bubblewrap), then try again.'
    else {
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-box-'))
      try {
        const { command, args, env } = boxed('/bin/true', [], { read: [], write: [tmp], run: [], network: 'none' })
        execFileSync(command, args, { cwd: tmp, env, stdio: ['ignore', 'ignore', 'pipe'], timeout: 10_000 })
      } catch (e) {
        const said = String((e as { stderr?: Buffer }).stderr ?? '').trim().split('\n')[0] || (e as Error).message.split('\n')[0]
        found = `bubblewrap is installed but this computer would not let it make a box (${said}). On Ubuntu, that is its limit on user namespaces: see https://ubuntu.com/blog/ubuntu-23-10-restricted-unprivileged-user-namespaces.`
      } finally {
        fs.rmSync(tmp, { recursive: true, force: true })
      }
    }
  } else {
    found = 'It runs its programs boxed in by the system, which OpenKumi can do on macOS and Linux only so far.'
  }
  probed = { problem: found }
  return found
}

/** Text as a sandbox profile writes it. */
const quoted = (text: string) => JSON.stringify(text)

/** The macOS profile for a run: everything the system allows, then the home folder, other disks, temp and the network taken away, then what the run is given put back. The last rule that matches is the one that counts. */
function profile(box: Box): string {
  const home = real(os.homedir())
  const closed = [home, '/Volumes', '/private/tmp', '/private/var/folders', '/Users']
  const readable = [...box.read, ...box.write, ...box.run].map(real)
  const subpaths = (paths: string[]) => paths.map((p) => `(subpath ${quoted(p)})`).join(' ')
  return [
    '(version 1)',
    '(allow default)',
    // No other program, and no talking to other apps: a program it starts, or one it asks to, would not be boxed in.
    '(deny process-exec*)',
    `(allow process-exec* ${subpaths(box.run.map(real))})`,
    '(deny appleevent-send)',
    // Nor reading what the person copied.
    '(deny mach-lookup (global-name "com.apple.pasteboard.1"))',
    '(deny network*)',
    ...(box.network === 'loopback'
      ? ['(allow network-bind (local ip "localhost:*"))', '(allow network-inbound (local ip "localhost:*"))', '(allow network-outbound (remote ip "localhost:*"))']
      : []),
    // What is in a file, and its extended attributes; where files are and how large stays visible, as it does to anyone on the computer.
    `(deny file-read-data file-read-xattr ${subpaths(closed)})`,
    `(allow file-read-data file-read-xattr ${subpaths(readable)})`,
    '(deny file-write*)',
    `(allow file-write* ${subpaths(box.write.map(real))} (literal "/dev/null") (literal "/dev/zero") (literal "/dev/dtracehelper") (regex #"^/dev/fd/"))`,
    '',
  ].join('\n')
}

/** The system's own folders, read-only, for a Linux box: what programs and their libraries, fonts and settings need. */
const SYSTEM = ['/usr', '/bin', '/sbin', '/lib', '/lib32', '/lib64', '/etc', '/var/cache/fontconfig', '/opt']

/** The bubblewrap arguments for a run: a new root holding the system's folders and what the run is given, and nothing else. */
function bwrapArgs(box: Box, cwd: string): string[] {
  const args = ['--die-with-parent', '--new-session', '--unshare-all', '--cap-drop', 'ALL', '--clearenv']
  for (const dir of SYSTEM) args.push('--ro-bind-try', dir, dir)
  args.push('--proc', '/proc', '--dev', '/dev', '--tmpfs', '/tmp', '--tmpfs', '/run')
  // The run's own folders come after /tmp's empty one, so one inside it (the app's own files, run from a mounted image) is there.
  for (const p of [...box.read, ...box.run].map(real)) args.push('--ro-bind-try', p, p)
  for (const p of box.write.map(real)) args.push('--bind', p, p)
  args.push('--chdir', real(cwd))
  return args
}

/**
 * How to start `command` with `args` in a box: the program, its arguments and the environment to
 * start it with. The program is given only `env` (and a PATH of the system's folders), since
 * nothing else of the server's is meant for it.
 */
export function boxed(command: string, args: string[], box: Box, cwd = box.write[0], env: Record<string, string> = {}): { command: string; args: string[]; env: Record<string, string> } {
  const given = { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', ...env }
  if (process.platform === 'darwin') return { command: SANDBOX_EXEC, args: ['-p', profile(box), command, ...args], env: given }
  if (process.platform === 'linux') {
    const settings = Object.entries(given).flatMap(([name, value]) => ['--setenv', name, value])
    return { command: bwrap ?? findBwrap() ?? 'bwrap', args: [...bwrapArgs(box, cwd), ...settings, '--', command, ...args], env: { PATH: given.PATH } }
  }
  throw new Error(problem() ?? 'There is no box for programs on this computer.')
}
