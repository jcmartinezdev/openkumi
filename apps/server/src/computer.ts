// What the computer this runs on is called.
import { execFileSync } from 'node:child_process'
import os from 'node:os'

/**
 * The name of the computer this runs on, as people call it: on a Mac the one its owner gave it in
 * System Settings ("Ana’s Mac mini"), elsewhere its host name without the network's part
 * ("mac-mini", not "mac-mini.fritz.box"). OPENKUMI_COMPUTER_NAME stands in for it, for tests and
 * pictures. Looked up once: a computer renamed is called the new name from the next start on.
 */
let ownName: string | undefined
export const computerName = () => (ownName ??= process.env.OPENKUMI_COMPUTER_NAME?.trim() || macName() || os.hostname().split('.')[0] || 'OpenKumi')
function macName(): string {
  if (process.platform !== 'darwin') return ''
  try {
    return execFileSync('scutil', ['--get', 'ComputerName'], { encoding: 'utf8', timeout: 2000, stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return ''
  }
}
