// What a bot is doing, in a few plain words, from the tool call it made. Shown the same way in every app.

export function parse(json: string): Record<string, any> {
  try {
    return JSON.parse(json) ?? {}
  } catch {
    return {}
  }
}

/** The superpowers whose names do not come out of their ids. */
const NAMES: Record<string, string> = { 'apple-calendar': 'Apple Calendar', 'icloud-mail': 'iCloud Mail', youtube: 'YouTube' }
/** A superpower's id as words: "notion" is "Notion". */
const title = (id: unknown) => NAMES[String(id)] ?? String(id ?? '').replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase())

export const site = (url: unknown) => String(url ?? '').replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')

/** A short human description of a tool call, e.g. "Open example.com". */
export function describe(call: { name: string; arguments: string }): string {
  const a = parse(call.arguments)
  switch (call.name) {
    case 'browser_navigate': return `Open ${site(a.url)}`
    case 'browser_snapshot': return 'Look at the page'
    case 'browser_click': return 'Click on the page'
    case 'browser_type': return a.secret ? `Type the secret “${a.secret}”` : `Type “${String(a.text ?? '').slice(0, 60)}”`
    case 'browser_select': return `Select “${a.option ?? ''}”`
    case 'browser_press_key': return `Press ${a.key ?? ''}`
    case 'browser_scroll': return `Scroll ${a.direction ?? ''}`
    case 'browser_back': return 'Go back'
    case 'browser_read': return 'Read the page'
    case 'browser_eval': return 'Run a script in the page'
    // An address may name a secret where its value goes; what is said of it stops before that.
    case 'web_fetch': return `${a.method && a.method !== 'GET' ? 'Send to' : 'Fetch'} ${site(String(a.url ?? '').split(/[?#]/)[0])}`
    case 'browser_sign_in': return a.login ? `Sign in with the login “${a.login}”` : 'Sign in'
    case 'ask_secret': return `Ask for ${a.what || 'a secret'}`
    case 'ask_login': return `Ask for the login of ${a.what || a.site || 'a site'}`
    case 'save_secret': return a.value ? `Keep ${a.what || 'a secret'} in its vault` : `Make up a password for ${a.site ?? 'a site'}`
    case 'spawn_subagent': return `Start subagent “${a.name ?? ''}”`
    case 'wait_subagents': return 'Wait for subagents'
    case 'list_subagents': return 'Check on subagents'
    case 'read_subagent': return 'Read a subagent’s progress'
    case 'message_subagent': return 'Message a subagent'
    case 'cancel_subagent': return 'Stop a subagent'
    case 'browser_upload': return `Attach ${a.path ?? 'a file'}`
    case 'list_automations': return 'Check automations'
    case 'create_automation': return `${a.watch ? 'Watch' : 'Schedule'} “${a.title ?? ''}”`
    case 'update_automation': return a.paused === true ? 'Pause an automation' : a.paused === false ? 'Resume an automation' : 'Change an automation'
    case 'delete_automation': return 'Delete an automation'
    case 'follow': return a.stop === true ? 'Stop following' : a.id ? 'Follow it until it’s done' : 'Check what it follows'
    case 'create_bot': return `Create bot “${a.name ?? ''}”`
    case 'update_bot': return `Change ${title(a.bot_id)}`
    case 'message_bot': return `Write to ${title(a.bot_id)}`
    case 'list_bots': return 'List bots'
    case 'ask_user': return 'Ask you a question'
    case 'notify_user': return a.kind === 'read' ? 'Mark this for you to read' : 'Say that it needs you'
    case 'list_files': return `Look in ${a.path || 'its folder'}`
    case 'show_files': {
      const files: unknown[] = Array.isArray(a.files) ? a.files : []
      return files.length === 1 ? `Show you ${files[0]}` : `Show you ${files.length || 'some'} files`
    }
    case 'read_file': return String(a.path ?? '').startsWith('superpowers/') ? `Read how to use ${title(String(a.path).split('/')[1])}` : `Read ${a.path ?? 'a file'}`
    case 'write_file':
    case 'edit_file':
      // The bot changing how it will behave from now on is worth saying plainly.
      return a.path === 'AGENTS.md' ? 'Update its own instructions' : String(a.path ?? '').startsWith('memory/') ? `Save a note in ${a.path}` : `${call.name === 'edit_file' ? 'Edit' : 'Write'} ${a.path ?? 'a file'}`
    case 'search_files': return `Search its files for “${a.query ?? ''}”`
    case 'move_file': return `Move ${a.from ?? ''} to ${a.to ?? ''}`
    case 'delete_file': return `Delete ${a.path ?? 'a file'}`
    default: {
      // Tools from a superpower's service are named mcp__<superpower>__<tool>.
      const [, power, tool] = call.name.match(/^mcp__(.+?)__(.+)$/) ?? []
      return power ? `${title(power)}: ${tool.replace(/_/g, ' ')}` : call.name
    }
  }
}
