// The tools of the superpowers that run a program OpenKumi downloads (see kits.ts), for a bot
// that has them switched on, and why any of them cannot be used on this computer.
import { enabledSuperpowers, kitOf } from '../superpowers.ts'
import type { Tool } from '../tools.ts'
import { editingTools } from './editing.ts'
import { kitProblem } from './kits.ts'
import { remotionTools } from './remotion.ts'

export function kitTools(botId: string): { tools: Tool[]; problems: Record<string, string> } {
  const tools: Tool[] = []
  const problems: Record<string, string> = {}
  for (const id of enabledSuperpowers(botId)) {
    const kit = kitOf(id)
    if (!kit) continue
    const why = kitProblem(kit)
    if (why) problems[id] = why
    else tools.push(...(kit === 'ffmpeg' ? editingTools : remotionTools))
  }
  return { tools, problems }
}
