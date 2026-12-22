// What a bot waits for its owner's yes to, and how the owner lets it use its superpowers, as both
// apps show them. An action the owner set to "Ask me first" stands on the bot's conversation
// (Thread.approvals) with its "Needs you" mark, so every device shows the same card over its
// composer, and answering on one closes it on the others. The answer reaches the bot as a message,
// which the conversation shows as the card was answered (Said.approval).
import { useEffect, useRef, useState } from 'react'
import type { Allowance, Approval, ApprovalAnswer, MailFound, MailServerAt, MailServersAt, NewPosts, PowerSettings, PowerSettingsView, Said, ServiceQuestion, Thread } from '@openkumi/shared'
import { t } from '@openkumi/shared/i18n'
import { ApiError, api, useStore } from './store'
import type { VideoChanges } from './youtube'

const NONE: Approval[] = []

/** What waits for the owner's yes in a conversation: none in a subagent's thread, or one that was set aside. */
export const openApprovals = (thread: Thread | undefined): Approval[] => (thread && !thread.parentId && !thread.archivedAt && thread.approvals?.length ? thread.approvals : NONE)

/**
 * The owner answers: does it ("allow"), keeps a mail as a draft instead ("draft"), or says no
 * ("decline"). `edit` is a mail as they changed it. A question of the service's own (Approval.asks)
 * is answered with one of its choices, by its id (`option`).
 */
export const answerApproval = (thread: Thread, approval: Approval, answer: 'allow' | 'draft' | 'decline', edit?: { subject?: string; body?: string } | VideoChanges, option?: string) =>
  api<{ answer: ApprovalAnswer; outcome: string }>('POST', `/api/threads/${encodeURIComponent(thread.id)}/approvals/${encodeURIComponent(approval.id)}`, { answer, ...(edit ? { edit } : {}), ...(option ? { option } : {}) })

/** A question a service has for the owner before a bot may read what others sent, put to them ahead of time, with what to answer it under. */
export interface ReadingQuestion {
  question?: ServiceQuestion
  token?: string
  /** The service asks nothing (more): the owner answered, or there was nothing for it to ask about. */
  done?: true
}

/**
 * Puts a service's own questions about reading to the owner, one at a time: without an answer the
 * first is given, with one (`token` and the chosen `option`) the next, until `done`.
 */
export const aboutReading = (botId: string, power: string, answer?: { token: string; option: string }) =>
  api<ReadingQuestion>('POST', `/api/bots/${encodeURIComponent(botId)}/superpowers/${encodeURIComponent(power)}/reading`, answer ?? {})

/** The icons of superpowers fetched for the cards, by id: each is asked for once while the app runs. */
const icons = new Map<string, string>()
const asking = new Map<string, Promise<void>>()

/**
 * A superpower's icon, for a card about what a bot did with it: from the catalog when that is
 * here, otherwise fetched by itself. '' until it comes, and for a superpower with none.
 */
export function usePowerIcon(power: string | undefined): string {
  const fromCatalog = useStore((s) => (power ? s.superpowers.find((p) => p.id === power)?.icon : undefined))
  const connected = useStore((s) => s.connected)
  const [, got] = useState(0)
  useEffect(() => {
    if (!power || fromCatalog !== undefined || icons.has(power) || !connected) return
    let current = true
    const on =
      asking.get(power) ??
      api<{ icon?: string }>('GET', `/api/superpowers/${encodeURIComponent(power)}/icon`)
        // A server from before it gave icons alone, or a superpower no longer there: drawn with its first letter.
        // Anything else (the connection dropped) is asked again the next time a card shows it.
        .then(
          (answer) => void icons.set(power, typeof answer.icon === 'string' ? answer.icon : ''),
          (e: unknown) => void (e instanceof ApiError && e.status === 404 && icons.set(power, '')),
        )
        .finally(() => asking.delete(power))
    asking.set(power, on)
    void on.then(() => current && got((n) => n + 1))
    return () => {
      current = false
    }
  }, [power, fromCatalog, connected])
  if (!power) return ''
  return fromCatalog ?? icons.get(power) ?? ''
}

/** How an answer reads in the conversation, after what it was: "you allowed it", "you said no". */
export function answered(said: NonNullable<Said['approval']>): string {
  if (said.answer === 'allowed') return t('you allowed it')
  if (said.answer === 'drafted') return t('kept as a draft')
  if (said.answer === 'declined') return t('you said no')
  return t('you allowed it, but it failed')
}

/** The three choices of an action, as the owner reads them. */
export const ALLOWANCES: readonly (readonly [Allowance, string])[] = [
  ['own', t('On its own')],
  ['ask', t('Ask me first')],
  ['never', t('Never')],
]

/** The three ways a mail the bot writes can go. */
export const SENDING: readonly { id: NonNullable<PowerSettings['sending']>; name: string; about: (bot: string, app?: string) => string }[] = [
  { id: 'drafts', name: t('Drafts only'), about: (bot, app = 'Mail') => t('{bot} writes the mail and leaves it in your Drafts folder. You read it and send it yourself, from {app}.', { bot, app }) },
  { id: 'ask', name: t('Ask me each time'), about: (bot) => t('{bot} shows you the mail on a card. It goes when you press Send, here or on your phone.', { bot }) },
  { id: 'own', name: t('Send on its own'), about: (bot) => t('{bot} sends without asking, to the people you list. Mail to anyone else follows the choice under the list.', { bot }) },
]

/**
 * The line that ends the mail bots write, in every mailbox, and its one switch (the setting
 * `mailSignature`): Settings › General on the computer, Settings on the phone. The server writes
 * the same words, in the language the person reads OpenKumi in (apps/server/src/mail/line.ts).
 */
export const MAIL_LINE = t('Sent with OpenKumi, my AI assistant')
export const MAIL_LINE_SWITCH = {
  section: t('Mail'),
  name: t('End mail with “Sent with OpenKumi”'),
  on: t('Mail your bots write ends with “{line}”, so whoever reads it knows an AI wrote it. For every bot and every mailbox.', { line: MAIL_LINE }),
  off: t('Mail your bots write ends without saying an AI wrote it.'),
}

export const VIDEO_RENDERERS = {
  remotion: { name: 'Remotion', about: t('Animate React components with frame-by-frame control.') },
  hyperframes: { name: 'HyperFrames', about: t('Animate HTML and CSS in a local browser.') },
}
export const VIDEO_RENDERER_NOTE = t('For new projects. Name a different renderer in chat to use it for just one video.')

/**
 * Where a post the bot writes goes when it gives no time, for a superpower that publishes posts. A
 * place other than drafts needs scheduling or publishing (`needs`), and what it means depends on
 * how the owner set that: done at once, or shown on a card first. Picked while that is set to
 * Never, it becomes Ask me first.
 */
export const NEW_POSTS: readonly { id: NewPosts; name: string; needs?: 'schedule' | 'publish'; about: (bot: string, app: string, allowed: Allowance) => string }[] = [
  { id: 'drafts', name: t('Drafts'), about: (bot, app) => t('{bot} leaves each post in your {app} drafts. You schedule or publish it yourself.', { bot, app }) },
  {
    id: 'queue',
    name: t('Your queue'),
    needs: 'schedule',
    about: (bot, app, allowed) =>
      allowed === 'own' ? t('Each post takes the next free slot in your {app} queue, and goes out then.', { app }) : t('{bot} shows you each post on a card first. Once you say yes, it takes the next free slot in your {app} queue.', { bot, app }),
  },
  {
    id: 'now',
    name: t('Published right away'),
    needs: 'publish',
    about: (bot, _app, allowed) => (allowed === 'own' ? t('Each post goes out as soon as {bot} writes it.', { bot }) : t('{bot} shows you each post on a card first. It goes out the moment you say yes.', { bot })),
  },
]

/** What the conversation says of something kept as a draft instead: a mail is there to send, a post to schedule or publish. */
export const draftedLine = (said: Pick<NonNullable<Said['approval']>, 'powerName' | 'card'>) =>
  !said.card || said.card.kind === 'mail' ? t('In your Drafts in {app}, for you to send.', { app: said.powerName }) : t('In your drafts in {app}.', { app: said.powerName })

const settingsPath = (botId: string, power: string) => `/api/bots/${encodeURIComponent(botId)}/superpowers/${encodeURIComponent(power)}/settings`

/**
 * A superpower's settings for a bot, fetched again whenever they change on any device. `fresh`
 * has the server look again at what the account has (its calendars, its folders) when it is first fetched.
 */
export function usePowerSettings(botId: string, power: string, fresh = false): {
  view: PowerSettingsView | null
  error: string
  change: (patch: Record<string, unknown>) => Promise<void>
} {
  const version = useStore((s) => s.powerSettingsVersion[`${botId}/${power}`] ?? 0)
  const connected = useStore((s) => s.connected)
  // Signed out and signed in again: the account is looked at again, and why the last look failed goes.
  const signedOut = useStore((s) => s.superpowerStatus[botId]?.[power]?.state === 'needs-login')
  const [fetched, setFetched] = useState<{ key: string; view: PowerSettingsView } | null>(null)
  const [error, setError] = useState('')
  const key = `${botId}/${power}`
  // The account is looked at once, from when that is asked for, and once more each time its sign-in
  // is lost or comes back. What the look finds is saved, and the change that saving makes known comes
  // here too, often before the look's own answer: it is then the settings as they are that are
  // fetched. Were the look not taken as done by then, it would be asked for again, its answer passed
  // over for the next change, and the page left without settings.
  const looked = useRef('')
  useEffect(() => {
    if (!connected) return
    let current = true
    const look = fresh && looked.current !== `${key}/${signedOut}`
    if (look) looked.current = `${key}/${signedOut}`
    const get = (looking: boolean) => api<PowerSettingsView>('GET', `${settingsPath(botId, power)}${looking ? '?fresh' : ''}`)
    // A look the service refused (a password taken back, a sign-in run out) still shows the settings as
    // saved, with why they may be out of date.
    let missed = ''
    get(look)
      .catch((e: Error) => {
        if (!look) throw e
        missed = t('Couldn’t look at the account again, so this is what it had when last seen. {error}', { error: e.message })
        return get(false)
      })
      .then(
        (view) => current && (setError(missed), setFetched({ key, view })),
        (e: Error) => current && setError(e.message),
      )
    return () => {
      current = false
    }
  }, [botId, power, version, connected, signedOut])
  const change = async (patch: Record<string, unknown>) => {
    setError('')
    try {
      const view = await api<PowerSettingsView>('PATCH', settingsPath(botId, power), patch)
      setFetched({ key, view })
    } catch (e: any) {
      setError(e.message)
      throw e
    }
  }
  return { view: fetched?.key === key ? fetched.view : null, error, change }
}

/** Gives a bot's account and app-specific password for a superpower: tried, kept, and what the account has to choose from comes back. */
export const givePassword = (botId: string, power: string, account: string, password: string, where?: { servers: MailServersAt; user: string; source: MailFound['source'] }) =>
  api<PowerSettingsView>('POST', `/api/bots/${encodeURIComponent(botId)}/superpowers/${encodeURIComponent(power)}/password`, { account, password, ...where })

/** What OpenKumi finds out about the mailbox of an address, for a superpower whose mailbox can be at any provider: asked before the password is. */
export const findMail = (botId: string, power: string, address: string) => api<MailFound>('POST', `/api/bots/${encodeURIComponent(botId)}/superpowers/${encodeURIComponent(power)}/find`, { address })

/** Where what was found about a mailbox came from, as the owner is told it, or '' for what OpenKumi knows itself. */
export function mailSource(found: MailFound, address: string): string {
  const domain = address.split('@').pop() ?? ''
  return {
    list: '',
    mx: t('{domain} has its mail at {provider}', { domain, provider: found.provider }),
    domain: t('published by {domain} itself', { domain }),
    database: t('from Mozilla’s list of mail providers'),
    dns: t('from the records of {domain}', { domain }),
    guess: t('server names that were guessed, and answered'),
    hand: t('set up by hand'),
    none: '',
  }[found.source]
}

/** A mail server in a few words: its port, and that it is encrypted. */
export const mailServerLabel = (server: MailServerAt) => t('{port} · encrypted', { port: server.port })

/** Activating was given up: an account kept for it goes. */
export const giveUpPassword = (botId: string, power: string) => api('DELETE', `/api/bots/${encodeURIComponent(botId)}/superpowers/${encodeURIComponent(power)}/password`)

/** Changes a superpower's settings for a bot, outside a page that shows them. */
export const changePowerSettings = (botId: string, power: string, patch: Record<string, unknown>) => api<PowerSettingsView>('PATCH', settingsPath(botId, power), patch)

/** The name a superpower's password is to be given at the service: its pattern with the bot's name in it. */
export const passwordName = (pattern: string, bot: string) => pattern.replace('{bot}', bot)
