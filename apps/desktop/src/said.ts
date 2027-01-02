// What a program this app ran has printed, once it has ended.
//
// That a program ended is told one way, and what it printed is read another, so the ending can be
// told first: on a busy computer it is, now and then, by a few milliseconds. Whoever reads the
// answer at that moment finds none, and takes a change that was made for one that was not. So
// what it printed is read to its end first, which comes right after. That is not waited for long:
// something the program started may still hold what it prints into, long after it has ended.

/** What a program prints into, as this app reads it. */
type Printed = (NodeJS.ReadableStream & { readableEnded?: boolean; destroyed?: boolean }) | null

/** A program that was started: what it prints, and when it ends. */
interface Ran {
  stdout: Printed
  stderr: Printed
  once(event: 'exit', heard: (code: number) => void): unknown
}

/** Resolves once nothing more comes from what a program printed into, or `wait` ms have gone by. */
function readOut(stream: Printed, wait: number): Promise<void> {
  return new Promise((resolve) => {
    if (!stream || stream.readableEnded || stream.destroyed) return resolve()
    const late = setTimeout(resolve, wait)
    const done = () => (clearTimeout(late), resolve())
    stream.once('end', done)
    stream.once('close', done)
    stream.once('error', done)
  })
}

/** How a program ended and everything it printed, once it has ended and that has all been read. */
export function whatItSaid(child: Ran, wait = 2000): Promise<{ code: number; out: string; wrong: string }> {
  let out = ''
  let wrong = ''
  child.stdout?.on('data', (chunk: Buffer) => (out += chunk))
  child.stderr?.on('data', (chunk: Buffer) => (wrong += chunk))
  return new Promise((resolve) => {
    child.once('exit', (code) => void Promise.all([readOut(child.stdout, wait), readOut(child.stderr, wait)]).then(() => resolve({ code, out, wrong })))
  })
}
