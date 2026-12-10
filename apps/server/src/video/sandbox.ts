// The box a program OpenKumi runs for a bot (ffmpeg, a Remotion render) runs in. A bot has no
// shell, but these programs do what their arguments and files say, and those come from the bot:
// ffmpeg can read any file it is pointed at, fetch and send over the network, and write anywhere;
// a render runs the bot's own code in a browser. So the operating system holds each one in:
//
//   - it reads only the folders it is given (the bot's workspace, the program itself) and the
//     system's own files, never the rest of the home folder, other disks or other programs' temp;
//   - it writes only to the one folder of its run, which the server empties into the workspace;
//   - it reaches no network, or for a render only the two ports of this computer where its own
//     browser and page server talk to each other, so nothing else there (OpenKumi, other renders);
//   - nothing it starts gets out: on macOS it starts no program and loads no code but the ones it
//     is given and the system's, and asks the system for no service beyond a short list (no other
//     app, no sound, camera or screen, no clipboard); on Linux whatever it starts is in the same box.
//
// On macOS that is sandbox-exec with a profile made for the run, which allows nothing it does not
// list; on Linux, bubblewrap, with namespaces of its own. Elsewhere there is no box yet, and then
// nothing runs: problem() says why. One thing macOS's sandbox has no say over: a program running
// code of its own choosing can read the command lines of the person's other programs. Only fixed
// programs run in the box (a project's code runs in the render's browser alone), and a render
// reaches only its own ports, not OpenKumi, where the addresses on those command lines lead. Nor
// does the profile keep a program from listening on the computer's network addresses: a render
// does not, because its servers listen on loopback (loopback.mjs) and its browser opens no
// network sockets of its own (WebRTC is held to a proxy it does not have).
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
  /** Besides those programs and the system, where it may load code from: an app's own frameworks, when the program is the app. */
  code?: string[]
  /** Folders it may never read, even inside the system's: OpenKumi's own data. What it is given in them is read even so. */
  closed?: string[]
  /** No network at all, or only these ports of this computer's own addresses (a render's page server and browser). */
  network: 'none' | { loopback: number[] }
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

/** What every program needs to read on macOS: the system, its libraries and fonts, and Homebrew's programs, where Node may come from. Nothing of anyone's own. */
const MAC_SYSTEM = ['/System', '/usr', '/bin', '/sbin', '/Library/Fonts', '/Library/Frameworks', '/private/etc', '/private/var/db/timezone', '/opt/homebrew', '/dev']

/** The system services a program may ask for: logging, fonts, user and group names, and the like. No other app, no sound, camera or screen, no opening of apps, no clipboard. */
const MAC_SERVICES = [
  'com.apple.logd',
  'com.apple.system.logger',
  'com.apple.system.notification_center',
  'com.apple.system.opendirectoryd.libinfo',
  'com.apple.system.opendirectoryd.membership',
  'com.apple.bsd.dirhelper',
  'com.apple.FontObjectsServer',
  'com.apple.fonts',
  'com.apple.SecurityServer',
  'com.apple.securityd.xpc',
  'com.apple.distributed_notifications@Uv3',
  'com.apple.PowerManagement.control',
]

/** What a program may ask of the system's settings: about the computer, never about other programs (their arguments and environment). */
const MAC_SYSCTLS = [
  ...['hw.activecpu', 'hw.byteorder', 'hw.cacheconfig', 'hw.cachelinesize_compat', 'hw.cpufamily', 'hw.cpufrequency', 'hw.cputype', 'hw.l1dcachesize_compat', 'hw.l1icachesize_compat', 'hw.l2cachesize_compat', 'hw.l3cachesize_compat', 'hw.logicalcpu', 'hw.logicalcpu_max', 'hw.machine', 'hw.memsize', 'hw.ncpu', 'hw.nperflevels', 'hw.packages', 'hw.pagesize', 'hw.pagesize_compat', 'hw.physicalcpu', 'hw.physicalcpu_max', 'hw.tbfrequency_compat', 'hw.vectorunit', 'kern.argmax', 'kern.hostname', 'kern.maxfiles', 'kern.maxfilesperproc', 'kern.maxproc', 'kern.ngroups', 'kern.osproductversion', 'kern.osrelease', 'kern.ostype', 'kern.osvariant_status', 'kern.osversion', 'kern.secure_kernel', 'kern.tcsm_available', 'kern.tcsm_enable', 'kern.usrstack64', 'kern.version', 'machdep.cpu.brand_string', 'machdep.ptrauth_enabled', 'security.mac.lockdown_mode_state', 'sysctl.proc_cputype', 'vm.loadavg'].map((name) => `(sysctl-name ${quoted(name)})`),
  ...['hw.optional.', 'hw.perflevel', 'machdep.cpu.'].map((prefix) => `(sysctl-name-prefix ${quoted(prefix)})`),
]

/**
 * The macOS profile for a run. Nothing is allowed but what is listed (after Chrome's own sandbox
 * and Anthropic's sandbox-runtime): reading the system and what the run is given, writing its
 * folder, starting and loading code only from the programs it is given and the system, a few
 * system services, and, for a render, this computer's own addresses.
 */
function profile(box: Box): string {
  const given = [...box.read, ...box.write, ...box.run].map(real)
  const code = (box.code ?? []).map(real)
  const subpaths = (paths: string[]) => paths.map((p) => `(subpath ${quoted(p)})`).join(' ')
  return [
    '(version 1)',
    '(deny default (with message "openkumi-box"))',
    '(allow process-fork)',
    `(allow process-exec ${subpaths(box.run.map(real))})`,
    '(allow process-info* (target self))',
    '(allow process-info* (target same-sandbox))',
    '(allow signal (target same-sandbox))',
    '(allow mach-priv-task-port (target same-sandbox))',
    '(allow user-preference-read)',
    `(allow mach-lookup ${MAC_SERVICES.map((name) => `(global-name ${quoted(name)})`).join(' ')})`,
    // A render's browser hands its own processes their ports through a service of its own, which Chrome checks is asked for by its children.
    ...(box.network !== 'none' ? ['(allow mach-register mach-lookup (global-name-prefix "org.chromium.Chromium.MachPortRendezvousServer."))'] : []),
    '(allow ipc-posix-shm ipc-posix-sem)',
    '(allow iokit-open (iokit-registry-entry-class "IOSurfaceRootUserClient") (iokit-registry-entry-class "RootDomainUserClient") (iokit-user-client-class "IOSurfaceSendRight"))',
    '(allow iokit-get-properties)',
    '(allow system-socket (require-all (socket-domain AF_SYSTEM) (socket-protocol 2)))',
    `(allow sysctl-read ${MAC_SYSCTLS.join(' ')})`,
    '(allow sysctl-write (sysctl-name "kern.tcsm_enable"))',
    ...(box.network !== 'none'
      ? [
          // Listening: macOS's "localhost" here also matches every address, so this alone does not keep a listener off the network (see above).
          '(allow network-bind (local ip "localhost:*"))',
          '(allow network-inbound (local ip "localhost:*"))',
          ...(box.network.loopback.length ? [`(allow network-outbound ${box.network.loopback.map((port) => `(remote ip ${quoted(`localhost:${port}`)})`).join(' ')})`] : []),
          '(allow system-socket (socket-domain AF_UNIX))',
          // Which addresses this computer has, to serve the page on one of its own.
          '(allow sysctl-read (sysctl-name-prefix "net.routetable."))',
        ]
      : []),
    // Where folders are, to find a path; what is in them, and in files, only where it may read.
    '(allow file-read* (literal "/"))',
    '(allow file-read-metadata (vnode-type DIRECTORY) (vnode-type SYMLINK))',
    `(allow file-read* ${subpaths([...MAC_SYSTEM.map(real), ...code])})`,
    ...(box.closed?.length ? [`(deny file-read* ${subpaths(box.closed.map(real))})`] : []),
    `(allow file-read* ${subpaths(given)})`,
    `(allow file-ioctl (literal "/dev/null") (literal "/dev/zero") (literal "/dev/random") (literal "/dev/urandom") (literal "/dev/dtracehelper"))`,
    `(allow file-write* ${subpaths(box.write.map(real))} (literal "/dev/null") (literal "/dev/zero") (literal "/dev/dtracehelper") (regex #"^/dev/fd/"))`,
    // Code is loaded only from the system and the programs it is given, never from what it wrote or reads.
    `(deny file-map-executable)`,
    `(allow file-map-executable ${subpaths([...['/System', '/usr/lib', '/usr/local', '/opt/homebrew', ...box.run].map(real), ...code])})`,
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
  const code = (box.code ?? []).map(real)
  for (const p of code) args.push('--ro-bind-try', p, p)
  // OpenKumi's own data, should it be inside one of those folders, is covered with an empty one.
  for (const p of (box.closed ?? []).map(real)) if (fs.existsSync(p) && [...SYSTEM, ...code].some((dir) => p === dir || p.startsWith(dir + '/'))) args.push('--tmpfs', p)
  // The run's own folders come after those empty ones, so one inside them (the app's own files, run from a mounted image) is there.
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
