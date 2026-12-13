// A two-page Todoist account. Reject any write except completing the returned task.
import readline from 'node:readline'

for await (const line of readline.createInterface({ input: process.stdin })) {
  const { id, method, params } = JSON.parse(line)
  if (id === undefined) continue
  let result = {}
  if (method === 'initialize') {
    result = { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'todoist', version: '1' } }
  } else if (method === 'tools/list') {
    result.tools = ['find-tasks-by-date', 'complete-tasks'].map(name => ({
      name, inputSchema: { type: 'object' }, annotations: { readOnlyHint: name === 'find-tasks-by-date' },
    }))
  } else if (method === 'tools/call') {
    const args = params.arguments
    let response
    if (params.name === 'find-tasks-by-date' && args.overdueOption === 'include-overdue' && args.daysCount === 2) {
      response = args.cursor === 'next'
        ? { tasks: [{ id: 'hidden', checked: true, content: 'Already done', dueDate: '2026-01-01' }] }
        : { tasks: [{ id: 'private-id', content: 'Book train', priority: 'p1', dueDate: '2026-01-01' }], nextCursor: 'next' }
    } else if (params.name === 'complete-tasks' && JSON.stringify(args.ids) === '["private-id"]') {
      response = { completed: args.ids }
    }
    result = { isError: !response, content: [{ type: 'text', text: JSON.stringify(response ?? {}) }], structuredContent: response }
  }
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n')
}
