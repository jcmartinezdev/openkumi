// A superpower can use several kits. Keep the tools that work here even if, for example,
// the browser for animation needs a newer Linux. Nothing is downloaded until a tool runs.
import type { Tool } from '../tools.ts'
import { editingTools } from './editing.ts'
import { type Kit, kitProblem } from './kits.ts'
import { productionTools } from './production.ts'
import { projectTools } from './remotion.ts'

export function kitSupport(kits: Kit[] = [], check = kitProblem) {
  const available: Kit[] = []
  const tools: Tool[] = []
  const problems = new Set<string>()
  for (const kit of new Set(Array.isArray(kits) ? kits : [])) {
    if (kit !== 'ffmpeg' && kit !== 'remotion' && kit !== 'hyperframes') continue
    const why = check(kit)
    if (why) problems.add(why)
    else {
      available.push(kit)
      if (kit === 'ffmpeg') tools.push(...editingTools, ...productionTools)
    }
  }
  if (available.includes('remotion') || available.includes('hyperframes')) tools.push(...projectTools(available))
  return { available, tools, problem: [...problems].join(' ') }
}
