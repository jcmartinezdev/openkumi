// For the tests: a person's server that is slow to stop, as one is whose bots' browsers take long
// to close. Loaded before the server itself (`node --import`), it holds back what the server does
// when it is told to stop, for as long as the file named in OPENKUMI_TEST_SLOW_STOP is there. Only
// in a person's own server ("--for"), never in the first person's, which starts it.
import fs from 'node:fs'

const held = process.env.OPENKUMI_TEST_SLOW_STOP
if (held && process.argv.includes('--for')) {
  const on = process.on.bind(process)
  process.on = (event, heard) =>
    on(event, event !== 'SIGTERM' ? heard : (...said) => {
      const wait = () => (fs.existsSync(held) ? void setTimeout(wait, 200) : heard(...said))
      wait()
    })
}
