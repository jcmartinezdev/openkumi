// What a bot is doing, in a few plain words, from the tool call it made. Shown the same way in every app.
import { t } from '@openkumi/shared/i18n'

export function parse(json: string): Record<string, any> {
  try {
    return JSON.parse(json) ?? {}
  } catch {
    return {}
  }
}

/** The superpowers whose names do not come out of their ids. */
const NAMES: Record<string, string> = { 'apple-calendar': 'Apple Calendar', 'icloud-mail': 'iCloud Mail', youtube: 'YouTube', 'video-studio': 'Video Studio' }
/** A superpower's id as words: "notion" is "Notion". */
const title = (id: unknown) => NAMES[String(id)] ?? String(id ?? '').replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase())

export const site = (url: unknown) => String(url ?? '').replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')

/** A short human description of a tool call, e.g. "Open example.com". */
export function describe(call: { name: string; arguments: string }): string {
  const a = parse(call.arguments)
  switch (call.name) {
    case 'browser_navigate': return t('Open {site}', { site: site(a.url) })
    case 'browser_snapshot': return t('Look at the page')
    case 'browser_click': return t('Click on the page')
    case 'browser_type': return a.secret ? t('Type the secret “{secret}”', { secret: String(a.secret) }) : t('Type “{text}”', { text: String(a.text ?? '').slice(0, 60) })
    case 'browser_select': return t('Select “{option}”', { option: String(a.option ?? '') })
    case 'browser_press_key': return t('Press {key}', { key: String(a.key ?? '') })
    case 'browser_scroll': return t('{direction, select, up {Scroll up} down {Scroll down} other {Scroll {direction}}}', { direction: String(a.direction ?? '') })
    case 'browser_back': return t('Go back')
    case 'browser_read': return t('Read the page')
    case 'browser_eval': return t('Run a script in the page')
    // An address may name a secret where its value goes; what is said of it stops before that.
    case 'web_fetch': {
      const where = site(String(a.url ?? '').split(/[?#]/)[0])
      return a.method && a.method !== 'GET' ? t('Send to {site}', { site: where }) : t('Fetch {site}', { site: where })
    }
    case 'web_download': return t('Download {site}', { site: site(String(a.url ?? '').split(/[?#]/)[0]) })
    // Video Studio's tools (apps/server/src/video/).
    case 'video_info': return a.path == null ? t('Check a video') : t('Check {path}', { path: String(a.path) })
    case 'ffmpeg': return a.output == null ? t('Edit a video') : t('Make {path} with ffmpeg', { path: String(a.output) })
    case 'look_at_video': return a.path == null ? t('Look at a video') : t('Look at {path}', { path: String(a.path) })
    case 'video_voiceover': return t('Generate a voiceover')
    case 'video_captions': return t('Add captions')
    case 'video_mix_audio': return t('Mix the audio')
    case 'video_new': return t('Start the video {path}', { path: String(a.folder ?? '') })
    case 'video_import': return t('Add {path} to the video project', { path: String(a.path ?? '') })
    case 'remotion_still': return t('Look at frames of {composition}', { composition: String(a.composition ?? a.project ?? '') })
    case 'video_render': return a.draft ? t('Render a draft of {composition}', { composition: String(a.composition ?? a.project ?? '') }) : t('Render {composition}', { composition: String(a.composition ?? a.project ?? '') })
    case 'browser_sign_in': return a.login ? t('Sign in with the login “{login}”', { login: String(a.login) }) : t('Sign in')
    case 'ask_secret': return a.what ? t('Ask for {what}', { what: String(a.what) }) : t('Ask for a secret')
    case 'ask_login': return a.what || a.site ? t('Ask for the login of {site}', { site: String(a.what || a.site) }) : t('Ask for the login of a site')
    case 'save_secret':
      if (a.value) return a.what ? t('Keep {what} in its vault', { what: String(a.what) }) : t('Keep a secret in its vault')
      return a.site == null ? t('Make up a password for a site') : t('Make up a password for {site}', { site: String(a.site) })
    case 'spawn_subagent': return t('Start subagent “{name}”', { name: String(a.name ?? '') })
    case 'wait_subagents': return t('Wait for subagents')
    case 'list_subagents': return t('Check on subagents')
    case 'read_subagent': return t('Read a subagent’s progress')
    case 'message_subagent': return t('Message a subagent')
    case 'cancel_subagent': return t('Stop a subagent')
    case 'browser_upload': return a.path == null ? t('Attach a file') : t('Attach {path}', { path: String(a.path) })
    case 'list_artifacts': return t('Check artifacts')
    case 'read_artifact': return t('Read an artifact')
    case 'save_artifact': return t('Save an artifact')
    case 'refresh_artifact': return t('Refresh an artifact')
    case 'delete_artifact': return t('Delete an artifact')
    case 'list_automations': return t('Check automations')
    case 'create_automation': return a.watch ? t('Watch “{title}”', { title: String(a.title ?? '') }) : t('Schedule “{title}”', { title: String(a.title ?? '') })
    case 'update_automation': return a.paused === true ? t('Pause an automation') : a.paused === false ? t('Resume an automation') : t('Change an automation')
    case 'delete_automation': return t('Delete an automation')
    case 'follow': return a.stop === true ? t('Stop following') : a.id ? t('Follow it until it’s done') : t('Check what it follows')
    case 'find_superpowers': return a.query ? t('Look for a superpower for “{query}”', { query: String(a.query) }) : t('Look through the superpowers')
    case 'activate_superpower': return t('Offer you {power}', { power: title(a.superpower) })
    case 'deactivate_superpower': return t('Offer to deactivate {power}', { power: title(a.superpower) })
    case 'create_bot': return t('Create bot “{name}”', { name: String(a.name ?? '') })
    case 'update_bot': return t('Change {bot}', { bot: title(a.bot_id) })
    case 'message_bot': return t('Write to {bot}', { bot: title(a.bot_id) })
    case 'list_bots': return t('List bots')
    case 'ask_user': return t('Ask you a question')
    case 'notify_user': return a.kind === 'read' ? t('Mark this for you to read') : t('Say that it needs you')
    case 'list_files': return a.path ? t('Look in {path}', { path: String(a.path) }) : t('Look in its folder')
    case 'show_files': {
      const files: unknown[] = Array.isArray(a.files) ? a.files : []
      return files.length === 1 ? t('Show you {file}', { file: String(files[0]) }) : files.length ? t('Show you {count} files', { count: files.length }) : t('Show you some files')
    }
    case 'read_file':
      if (String(a.path ?? '').startsWith('superpowers/')) return t('Read how to use {power}', { power: title(String(a.path).split('/')[1]) })
      return a.path == null ? t('Read a file') : t('Read {path}', { path: String(a.path) })
    case 'write_file':
    case 'edit_file':
      // The bot changing how it will behave from now on is worth saying plainly.
      if (a.path === 'AGENTS.md') return t('Update its own instructions')
      if (String(a.path ?? '').startsWith('memory/')) return t('Save a note in {path}', { path: String(a.path) })
      if (call.name === 'edit_file') return a.path == null ? t('Edit a file') : t('Edit {path}', { path: String(a.path) })
      return a.path == null ? t('Write a file') : t('Write {path}', { path: String(a.path) })
    case 'search_files': return t('Search its files for “{query}”', { query: String(a.query ?? '') })
    case 'move_file': return t('Move {from} to {to}', { from: String(a.from ?? ''), to: String(a.to ?? '') })
    case 'delete_file': return a.path == null ? t('Delete a file') : t('Delete {path}', { path: String(a.path) })
    default: {
      // Tools from a superpower's service are named mcp__<superpower>__<tool>.
      const [, power, tool] = call.name.match(/^mcp__(.+?)__(.+)$/) ?? []
      return power ? `${title(power)}: ${tool.replace(/_/g, ' ')}` : call.name
    }
  }
}
