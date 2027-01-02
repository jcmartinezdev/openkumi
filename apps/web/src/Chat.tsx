import { firstPrompts } from '@openkumi/shared/templates'
import { Fragment, type ReactNode, createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Attachment, Bot, BotRef, Item, ItemData, Origin, OwnWords, Partial, ProactiveMark, Question, Thread } from '@openkumi/shared'
import { note } from '@openkumi/client/telemetry'
import { locale, richText, t } from '@openkumi/client/i18n'
import { MAX, addFiles, inGallery, ready, removeFile, sent, usePending } from '@openkumi/client/attachments'
import { clearFlag, markRead, unread } from '@openkumi/client/attention'
import { type ModelGone, goneWords, useModelStanding } from '@openkumi/client/models'
import { openQuestions, questionsIn, useAsking } from '@openkumi/client/questions'
import { type Reactions, canReact, reactionsOf, reactionsOn } from '@openkumi/client/reactions'
import { PROACTIVE_UPDATE, goesBackTo, stopFollowing, writtenAt } from '@openkumi/client/proactive'
import { openApprovals, usePowerIcon } from '@openkumi/client/approvals'
import { moment, momentFromToday, runBrief } from '@openkumi/client/automations'
import { useDictation } from '@openkumi/client/dictation'
import { useWriting, whereWritten, write } from '@openkumi/client/drafts'
import { putBack } from '@openkumi/client/tags'
import { botPlace } from '@openkumi/client/unsent'
import { channelRequest } from '@openkumi/client/channels'
import { SentFiles, Tray, picked } from './Attachments'
import { Gallery } from './Gallery'
import { CallButton, CallRecord } from './Call'
import { useChatActions } from './chatActions'
import { DictationFailed, Listening, MicButton, useListener } from './Dictation'
import { History, day } from './History'
import { type EditorHandle, MessageEditor } from './MessageEditor'
import { Icon } from './Icon'
import { CopyButton, FileLinks, Markdown } from './Markdown'
import { ModelPicker } from './ModelPicker'
import { PageFrame, PageViewer } from './PageFrame'
import { usePrefs } from './prefs'
import { desktop } from './desktop'
import { AskedRecord, Questions, WritingAnswer } from './Questions'
import { BotReaction, YourReaction } from './Reactions'
import { Answered, Approvals } from './Approvals'
import { UploadCard } from './Videos'
import { FollowCard, FollowNoteLine } from './Follows'
import { followNoteWords } from '@openkumi/client/follows'
import { lateLine } from '@openkumi/client/late'
import { OfferCard } from './Superpowers'
import { type Ask, type CardState, type RunSent, ASK_CARD, CARD_WORDS, askState, asksIn, cardTime, cardWhat, hasWork, mayBeAnswering, originWords, receivedState, runSentWords, sentByRuns, sentState } from '@openkumi/client/asks'
import { bothEnds, canTakeBack, fromWhom, letGo, sendNow, takeBack, useAnswering, useWaiting, waitingText, workOf } from '@openkumi/client/queue'
import { type ReportTile, clockFace, parseReport, reportLine, reportPreview, reportState, reportTile, reportTrouble } from '@openkumi/client/reports'
import { type SecretAsk, answerSecret, declineSecret, isSecretAsk, secretAsk } from '@openkumi/client/secrets'
import { isPowerOffer, powerOffer } from '@openkumi/client/offers'
import { describe, parse, site } from '@openkumi/client/steps'
import { type Cause, type Piece, type TurnLine, holds, inTurns, lineMark, lineParts, liveParts } from '@openkumi/client/turns'
import { type Part, type Spawned, type SubagentState, STATE_WORD, countWords, hideable, lineWords, outcomesIn, spawnedBy, stateOf, trayOf, waitingFor } from '@openkumi/client/subagents'
import { ArtifactCard, ArtifactLabel } from './Artifacts'
import { pointAt } from './settingsUi'
import { api, loadOlder, loadThread, mainThread, navigate, openAutomations, openArtifact, openSettings, openThread, rootOf, useStore } from './store'
import { useInFront } from './useInFront'
import { BotHead, FaceHead, Mascot } from './Mascot'
import { ChannelTile, PostedReport, channelOfThread } from './Channel'

type Call = Extract<ItemData, { type: 'function_call' }>

const FILE_TOOLS = new Set(['list_files', 'read_file', 'write_file', 'edit_file', 'search_files', 'move_file', 'delete_file'])
/** Video Studio's local tools. */
const VIDEO_TOOLS = new Set(['video_info', 'ffmpeg', 'look_at_video', 'video_captions', 'video_voiceover', 'video_mix_audio', 'video_new', 'video_import', 'remotion_still', 'video_render'])
const toolIcon = (name: string) =>
  name.startsWith('browser_') || name === 'web_fetch' || name === 'web_download' ? 'globe'
  : name.endsWith('_secret') || name === 'ask_login' ? 'key'
  : name.includes('subagent') ? 'agents'
  : name.endsWith('_automation') || name === 'list_automations' ? 'clock'
  : FILE_TOOLS.has(name) ? 'file'
  : name.startsWith('mcp__') || VIDEO_TOOLS.has(name) || name === 'run_command' ? 'sparkles'
  : 'bolt'

/** Opens a file of the bot's workspace in its settings; set by the chat that is showing. */
type OpenFile = (path: string) => void

/** One line in the activity log; expands to show details when there are any. */
function Step({ icon, label, trailing, children }: { icon: Parameters<typeof Icon>[0]['name']; label: ReactNode; trailing?: ReactNode; children?: ReactNode }) {
  const head = (
    <>
      <Icon name={icon} size={14} />
      <span className="step-label">{label}</span>
      {trailing}
    </>
  )
  const open = usePrefs().expandSteps
  if (!children) return <div className="step"><div className="step-head">{head}</div></div>
  return (
    <details className="step" open={open || undefined}>
      <summary className="step-head">{head}<Icon name="chevron" size={12} /></summary>
      <div className="step-body">{children}</div>
    </details>
  )
}

function ToolStep({ call, output, running, openFile }: { call: Call; output?: string; running: boolean; openFile?: OpenFile }) {
  const failed = output?.startsWith('Error:')
  const spawned = call.name === 'spawn_subagent' && output ? parse(output) : null
  const args = parse(call.arguments)
  // A file the bot wrote can be opened from the step that wrote it.
  const wrote = (call.name === 'write_file' || call.name === 'edit_file') && output !== undefined && !failed && typeof args.path === 'string' ? args.path.replace(/^\/+/, '') : null
  return (
    <Step
      icon={toolIcon(call.name)}
      label={describe(call)}
      trailing={
        <>
          {output === undefined ? running ? <span className="spinner" /> : <span className="faint">{t('interrupted')}</span> : failed && <span className="pill bad">{t('failed')}</span>}
          {spawned?.id && <SubagentLink id={spawned.id} />}
          {wrote && openFile && <button className="pill link" onClick={(e) => (e.preventDefault(), openFile(wrote))}>{t('View')}</button>}
        </>
      }
    >
      {call.name === 'run_command' && typeof args.command === 'string'
        ? <>
            {Array.isArray(args.inputs) && args.inputs.length > 0 && <pre>{args.inputs.map(String).join('\n')}</pre>}
            <pre>{args.command}</pre>
          </>
        : Object.keys(args).length > 0 && <pre>{JSON.stringify(args, null, 2)}</pre>}
      {output !== undefined && <pre>{output.length > 6000 ? output.slice(0, 6000) + '\n…' : output}</pre>}
    </Step>
  )
}

/** Opens a subagent's or a run's thread. Older ones are not in the list: the thread is fetched to see whose it is. */
function openChild(id: string, threads: Thread[]) {
  const child = threads.find((t) => t.id === id)
  if (child) return navigate(child.botId, child.id)
  loadThread(id).then((t) => t && navigate(t.botId, t.id), () => {})
}

function SubagentLink({ id }: { id: string }) {
  const threads = useStore((s) => s.threads)
  return (
    <button
      className="pill link"
      onClick={(e) => {
        e.preventDefault()
        openChild(id, threads)
      }}
    >
      {t('Open')}
    </button>
  )
}

/** What a report's card shows on its left: the app that started it, a page, the clock as it goes by, or a subagent's mark. */
function ReportTileMark({ tile, trouble, paused }: { tile: ReportTile; trouble: boolean; paused: boolean }) {
  const icon = usePowerIcon(tile.kind === 'app' ? tile.power || undefined : undefined)
  const drawn = (d: string) => (
    <svg className="ic" width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  )
  return (
    <span className={`rc-tile ${tile.kind}${tile.kind === 'app' && icon ? ' has-icon' : ''}`} aria-hidden>
      {tile.kind === 'app' ? (
        icon ? <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(icon)}`} alt="" draggable={false} /> : tile.name.slice(0, 1)
      ) : tile.kind === 'day' ? (
        <>
          <span className="rc-month">{tile.month}</span>
          <span className="rc-date">{tile.day}</span>
        </>
      ) : tile.kind === 'face' ? (
        drawn(clockFace(tile.time))
      ) : (
        <Icon name={tile.kind === 'page' ? 'globe' : tile.kind === 'loop' ? 'reload' : tile.kind === 'subagent' ? 'agents' : 'clock'} size={17} />
      )}
      {trouble && <span className="rc-badge">{paused ? <Icon name="pause" size={9} /> : <Icon name="x" size={9} />}</span>}
    </span>
  )
}

/**
 * What a subagent or a run of an automation came to. It arrives from outside the bot's turn, so it
 * sits in a card like a notification: what started it (the app it watches or that calls it, a web
 * page, the clock), its name, and the report's first line; the arrow opens the run, and anywhere
 * else unfolds the report. One that failed, or a watch that was paused, starts unfolded. A paused
 * watch ran nothing, so it has no run to open, only its settings.
 */
function Report({ id, at, text }: { id: number; at: number; text: string }) {
  const expand = usePrefs().expandSteps
  const report = parseReport(text)
  const automation = useStore((s) => (report?.automation ? s.automations.find((a) => a.id === report.automation) : undefined))
  const zone = useStore((s) => s.about.timeZone)
  const threads = useStore((s) => s.threads)
  const trouble = !!report && reportTrouble(report.status)
  const [open, setOpen] = useState<boolean | null>(null)
  if (!report) return <div data-item={id} className="notice">{text}</div>
  const { kind, name, run, status, body } = report
  const folds = !!body.trim()
  const shown = folds && (open ?? (trouble || expand))
  const state = reportState(status)
  const preview = reportPreview(body)
  const what = kind === 'subagent' ? 'subagent' : 'run'
  const openRun = t('{what, select, subagent {Open the subagent} other {Open the run}}', { what })
  const line = reportLine(report, automation, at, zone)
  return (
    <div data-item={id} className={`msg report-card${shown ? ' open' : ''}${trouble ? ' trouble' : ''}`}>
      <div className="rc-row">
        <button className="rc-fold" aria-expanded={folds ? shown : undefined} disabled={!folds} onClick={() => setOpen(!shown)}>
          <ReportTileMark tile={reportTile(report, automation)} trouble={trouble} paused={status === 'paused'} />
          <span className="rc-main">
            <span className="rc-top">
              <b className="rc-name">{name}</b>
              {state && <span className={`rc-state${trouble ? ' bad' : ''}`}>{state}</span>}
              <span className="rc-line">
                <span className="rc-what">{line.what}</span>
                {line.when && <span className="rc-when"> · {line.when}</span>}
              </span>
            </span>
            {preview && !shown && <span className="rc-preview">{preview}</span>}
          </span>
        </button>
        {run && (
          <button className="rc-go" title={openRun} aria-label={openRun} onClick={() => openChild(run, threads)}>
            <Icon name="arrow" size={15} />
          </button>
        )}
      </div>
      {shown && (
        <div className="rc-body">
          <Markdown text={body} />
          {!run && report.automation && (
            <div className="rc-foot">
              <button className="rc-settings" onClick={() => openAutomations(report.automation)}>{t('Automation settings')}<Icon name="chevron" size={11} /></button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * A bot asking for a secret (ask_secret): an API key, a password; or for a login (ask_login): the
 * user name and password of an account. While the bot waits, its owner types it here. It goes to
 * the server and into the bot's vault, and is never part of the conversation; afterwards the card
 * says what became of it.
 */
function SecretCard({ id, ask, name }: { id: number; ask: SecretAsk; name: string }) {
  const [value, setValue] = useState('')
  const [user, setUser] = useState(ask.user)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const act = (doing: Promise<unknown>) => {
    setBusy(true)
    setError('')
    doing.then(() => setValue(''), (e) => setError(e.message)).finally(() => setBusy(false))
  }
  if (ask.state !== 'waiting') {
    return (
      <div data-item={id} className="msg secret-card">
        <div className="secret-head"><Icon name="key" size={13} /><span className="eyebrow">{ask.login ? t('Login') : t('Secret')}</span></div>
        <div>
          {ask.what} <span className="report-word">{ask.state === 'saved' ? t('{login, select, true {saved as the login “{name}”, for {site}} other {saved as “{name}”, for {site}}}', { login: ask.login, name: ask.name, site: ask.site }) : ask.state === 'declined' ? t('not given') : t('not entered')}</span>
        </div>
      </div>
    )
  }
  return (
    <form
      data-item={id}
      className="msg secret-card waiting"
      onSubmit={(e) => {
        e.preventDefault()
        if (value && (!ask.login || user.trim()) && !busy) act(ask.login ? answerSecret(ask.callId, value, user) : answerSecret(ask.callId, value))
      }}
    >
      <div className="secret-head"><Icon name="key" size={13} /><span className="eyebrow">{t('{login, select, true {{name} needs a login} other {{name} needs a secret}}', { login: ask.login, name })}</span></div>
      <div className="secret-what">{ask.what}</div>
      {ask.login ? (
        <p>
          {richText('The password is kept encrypted as “{secret}”{replaces, select, true {, in place of the one it has} other {}}. {name} signs in to <b>{site}</b> with it by itself, without seeing it, whenever the site has signed it out.', { secret: ask.name, replaces: ask.replaces, name, site: ask.site, b: (s) => <strong>{s}</strong> })}
          {ask.where && <> <a href={ask.where} target="_blank" rel="noreferrer">{t('Where to find it')}</a></>}
        </p>
      ) : (
        <p>
          {richText('It is kept encrypted as “{secret}”{replaces, select, true {, in place of the one it has} other {}}. {name} uses it without seeing it, and it is sent only to <b>{site}</b>.', { secret: ask.name, replaces: ask.replaces, name, site: ask.site, b: (s) => <strong>{s}</strong> })}
          {ask.where && <> <a href={ask.where} target="_blank" rel="noreferrer">{t('Where to find it')}</a></>}
        </p>
      )}
      <div className="secret-entry">
        {ask.login && (
          <input type="text" autoComplete="off" autoCapitalize="off" spellCheck={false} aria-label={t('User name: {what}', { what: ask.what })} placeholder={t('User name or e-mail')} value={user} disabled={busy} onChange={(e) => setUser(e.target.value)} />
        )}
        <input type="password" autoComplete="off" spellCheck={false} aria-label={ask.login ? t('Password: {what}', { what: ask.what }) : ask.what} placeholder={ask.login ? t('Password') : t('Paste or type it here')} value={value} disabled={busy} onChange={(e) => setValue(e.target.value)} />
        <button type="submit" className="primary" disabled={!value || (ask.login && !user.trim()) || busy}>{t('Save')}</button>
        <button type="button" className="ghost" disabled={busy} onClick={() => act(declineSecret(ask.callId))}>{t('Not now')}</button>
      </div>
      {error && <small className="err">{error}</small>}
    </form>
  )
}

/** The chip on a card between bots: how it stands, in a word, with a mark for the ones that ask to be noticed. */
function CardChip({ state }: { state: CardState }) {
  const tone = state === 'read' || state === 'answered' ? 'ok' : state === 'held' || state === 'working' ? 'warn' : state === 'asks' ? 'asks' : 'quiet'
  return (
    <span className={`bm-chip ${tone}`}>
      {state === 'working' ? <span className="spinner run" /> : tone === 'ok' ? <Icon name="check" size={12} /> : state === 'unread' ? <Icon name="clock" size={12} /> : null}
      {t(CARD_WORDS[state])}
    </span>
  )
}

/**
 * The card a message between bots is drawn in, in either conversation: the other bot's head, its
 * name and what the card is (what this bot sent it, or what came from it), how it stands and when;
 * then what it holds; then a footer that opens the other end, in that bot's conversation.
 */
function BotCard({ id, className, other, what, state, at, open, foot, folded = false, origin, error, children }: {
  id: number
  className: string
  /** The other bot: the one written to, or the one that wrote. */
  other: BotRef
  what: string
  state: CardState
  at: number
  open: () => void
  foot?: ReactNode
  /** Only its header and a line: no footer, and not what began it. */
  folded?: boolean
  /** What began it. Missing from older servers. */
  origin?: Origin
  error: string
  children: ReactNode
}) {
  const bot = useStore((s) => s.bots).find((b) => b.id === other.id)
  return (
    <div data-item={id} className={`msg bot-card ${className}`}>
      <div className="bm-head">
        {bot ? <BotHead bot={bot} /> : <span className="avatar"><Icon name="agents" size={12} /></span>}
        <span className="bm-what grow"><b>{other.name}</b> · {what}</span>
        <CardChip state={state} />
        {at > 0 && <span className="bm-time" title={new Date(at).toLocaleString(locale())}>{cardTime(at)}</span>}
      </div>
      {origin && !folded && <StartedBy origin={origin} />}
      {children}
      {error && <div className="bm-error">{error}</div>}
      {!folded && (
        <div className="bm-foot">
          {foot}
          <span className="grow" />
          <button className="bm-open" title={t('Show it in {name}’s conversation', { name: other.name })} onClick={open}>{t('In {name}’s conversation', { name: other.name })}<Icon name="chevron" size={12} /></button>
        </div>
      )}
    </div>
  )
}

/** What began a message between bots, however many bots passed it on: opens the automation's run, or what the owner wrote. */
function StartedBy({ origin }: { origin: Origin }) {
  // The bot may have another id by now, which its thread says.
  const botId = useStore((s) => s.threads).find((thread) => thread.id === origin.threadId)?.botId ?? origin.bot.id
  const words = <span>{originWords(origin, (name) => <b>{name}</b>)}</span>
  const icon = <Icon name={origin.kind === 'automation' ? 'clock' : origin.via === 'call' ? 'phone' : 'message'} size={12} />
  if (!origin.threadId) return <div className="bm-origin">{icon}{words}</div>
  return <button className="bm-origin" onClick={() => navigate(botId, origin.threadId, origin.itemId)}>{icon}{words}<Icon name="chevron" size={12} /></button>
}

/** What a run of an automation sent to other bots, in a line: opens the run, which has the messages. */
function RunSentLine({ line, at, botId }: { line: RunSent; at: number; botId: string }) {
  return (
    <button className="run-sent" onClick={() => navigate(botId, line.run.id)}>
      {/* Each record it stands for is found here when it is looked for from the other bot's conversation. */}
      {line.ids.map((id) => <span key={id} data-item={id} />)}
      <Icon name="arrow" size={13} />
      <span className="grow">{runSentWords(line, (name) => <b>{name}</b>)}</span>
      <span className="bm-time" title={new Date(at).toLocaleString(locale())}>{cardTime(at)}</span>
      <Icon name="chevron" size={12} />
    </button>
  )
}

/** Opens the other end of a message between bots: its record in the other bot's conversation, or that bot's conversation when only that is left. */
function useOtherEnd(key: string | undefined, other: BotRef, received: boolean): { open: () => void; error: string } {
  const known = useStore((s) => s.bots).some((b) => b.id === other.id)
  const [error, setError] = useState('')
  const open = () => {
    if (!key) return known ? navigate(other.id) : undefined
    bothEnds(key).then(
      (ends) => {
        const end = received ? ends.received : ends.sent
        // Not read yet: it waits at the foot of the other bot's conversation.
        if (end) navigate(end.botId, end.threadId, end.itemId)
        else if (known) navigate(other.id)
        else setError(t('{name} is gone, and its conversation with it.', { name: other.name }))
      },
      (e) => setError(e.message),
    )
  }
  return { open, error }
}

/** How much of a long message is shown before it is asked for whole, in ems: .bm-text.cut in styles.css. */
const CUT_EM = 10

/** Words a bot wrote, cut to a few lines when they run long, with a way to read them all. */
function CardWords({ text, theirs }: { text: string; /** Another bot's: a link to a file in it is to that bot's workspace, so it opens nothing here. */ theirs: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const [long, setLong] = useState(false)
  const [whole, setWhole] = useState(false)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    // Cut only when there is a good deal more: a line or two over is shown as it is.
    const measure = () => setLong(el.scrollHeight > parseFloat(getComputedStyle(el).fontSize) * CUT_EM * 1.25)
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [text])
  const words = <Markdown text={text} />
  return (
    <>
      {/* A link in the part that is cut away, reached with the keyboard, shows the whole message. */}
      <div ref={box} className={`bm-text${long && !whole ? ' cut' : ''}`} onFocus={() => long && !whole && setWhole(true)}>{theirs ? <FileLinks.Provider value={null}>{words}</FileLinks.Provider> : words}</div>
      {long && (
        <button className={`bm-more${whole ? ' whole' : ''}`} onClick={() => setWhole(!whole)}>
          {whole ? t('Show less') : t('Show the whole message')}
          <Icon name="chevron" size={12} />
        </button>
      )}
    </>
  )
}

/** In a card's footer: what the owner wrote in that turn went with the message, as their own words. */
const YourWords = () => <span className="bm-words"><Icon name="check" size={12} />{t('Your words went with it')}</span>

/** Copies the other bot's answer, in the card's footer. */
function CopyAnswer({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const done = setTimeout(() => setCopied(false), 1600)
    return () => clearTimeout(done)
  }, [copied])
  return (
    <button className="bm-copy" onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true), () => {})}>
      <Icon name={copied ? 'check' : 'copy'} size={12} />
      {copied ? t('Copied') : t('Copy answer')}
    </button>
  )
}

/**
 * A message between bots that is not a question shown with its answer: one this bot sent (`to`),
 * read there or still waiting its turn, or one that came to it (`from`), which may ask for a reply
 * that this bot has given (`replied`).
 */
function BotMessage({ id, at, from, to, name, text, replyWanted, answers, replied, messageKey, files, keptIn, userSaid, withWords, origin }: {
  id: number
  at: number
  origin?: Origin
  /** What the owner wrote to the bot that sent it, which came with it. */
  userSaid?: OwnWords[]
  /** Sent: what the owner wrote in that turn went with it. */
  withWords?: boolean
  from?: BotRef
  to?: BotRef
  /** The bot whose conversation this is. */
  name: string
  text: string
  replyWanted: boolean
  /** Sent: it answers a message of that bot's. */
  answers?: boolean
  /** The keys of the messages this bot has answered, from asksIn. */
  replied: Set<string>
  messageKey?: string
  /** The files that went with it, and the conversation that keeps them: the one it was sent to. */
  files?: Attachment[]
  keptIn: string
}) {
  const other = (to ?? from)!
  const threads = useStore((s) => s.threads)
  const queue = useStore((s) => s.queue)
  const { open, error } = useOtherEnd(messageKey, other, !!to)
  const state = to ? sentState(messageKey, keptIn, threads, queue) : receivedState(replyWanted, messageKey, replied)
  const what = cardWhat({ sent: !!to, me: name, question: replyWanted, reply: !!answers })
  return (
    <BotCard id={id} className={`between ${to ? 'to' : 'from'}`} other={other} what={what} state={state} at={at} open={open} error={error} foot={withWords && <YourWords />} origin={origin}>
      <div className="bm-body">
        <CardWords text={text} theirs={!!from} />
        {userSaid?.map((said) => (
          <div key={said.at} className="own-words">
            <div className="own-words-head"><Icon name="check" size={12} />{t('What you wrote to {name}, {when}', { name: other.name, when: moment(said.at) })}</div>
            <div className="between-text">{said.text}</div>
          </div>
        ))}
        {!!files?.length && <SentFiles threadId={keptIn} files={files} />}
      </div>
    </BotCard>
  )
}

/**
 * What this bot asked another, with what came back, in one card: the question, what the other bot
 * did (asked of the server when unfolded, from its own conversation) and its answer in its own
 * words. Until it has answered, the chip says how the question stands.
 */
function AskBlock({ ask, name, keptIn }: { ask: Ask; name: string; keptIn: string }) {
  const threads = useStore((s) => s.threads)
  const queue = useStore((s) => s.queue)
  // Its conversation being at work does not say it is at work on this: the server is asked.
  const state = askState(ask, threads, queue, useAnswering(ask.key, mayBeAnswering(ask, threads), ask.question?.threadId))
  const { question, answer } = ask
  // The question as that bot got it; for an answer without its question here, that bot's record of the answer.
  const { open, error } = useOtherEnd(ask.key ?? answer?.key, ask.bot, !!ask.key)
  // A long question is cut to a few lines; a click shows all of it, and cuts it again.
  const [whole, setWhole] = useState(false)
  // Answered, the card folds to its header and the answer's first line: the bot that asked says what came of it right
  // after, so the whole of it is only a click away. It stays as it is left; asked for by either message, it opens.
  const sought = useContext(Sought)
  const [opened, setOpened] = useState(false)
  // Once each time it becomes the one sought (also when the answer it is sought by comes after the card was drawn).
  const [met, setMet] = useState(0)
  const target = sought && (sought === ask.at || sought === question?.id) ? sought : 0
  if (target !== met) {
    setMet(target)
    if (target) setOpened(true)
  }
  const preview = answer ? reportPreview(answer.text) : ''
  const folds = !!preview
  const folded = folds && !opened
  const what = question ? cardWhat({ sent: true, me: name, question: true }) : cardWhat({ sent: false, me: name, reply: true })
  const foot = (
    <>
      {question?.withWords && <YourWords />}
      {answer && <CopyAnswer text={answer.text} />}
    </>
  )
  return (
    <BotCard id={ask.at} className={`ask is-${state}`} other={ask.bot} what={what} state={ASK_CARD[state]} at={answer?.at ?? question?.at ?? 0} open={open} error={error} foot={foot} folded={folded} origin={ask.origin}>
      {folded && (
        <button className="bm-fold" aria-expanded={false} onClick={() => setOpened(true)}>
          <span className="bm-preview">{preview}</span>
          <Icon name="chevron" size={12} />
        </button>
      )}
      {question && !folded && (
        <div className="bm-q" data-item={question.id !== ask.at ? question.id : undefined}>
          <span className="bm-label">{t('{name} asked', { name })}</span>
          <div
            className={`bm-q-text${whole ? ' whole' : ''}`}
            role="button"
            tabIndex={0}
            aria-expanded={whole}
            onClick={() => setWhole(!whole)}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setWhole(!whole))}
          >
            {question.text}
          </div>
          {!!question.files?.length && <SentFiles threadId={question.threadId} files={question.files} />}
        </div>
      )}
      {/* A link to a file in the other bot's answer or steps is to its workspace, not this bot's: it does not open one here. */}
      {!folded && <FileLinks.Provider value={null}>
        {ask.key && hasWork(state) && <div className="bm-work"><AskWork askKey={ask.key} name={ask.bot.name} live={state === 'working'} upTo={answer?.id ?? 0} /></div>}
        {answer && (
          <div className="bm-body">
            <Markdown text={answer.text} />
            {!!answer.files?.length && <SentFiles threadId={keptIn} files={answer.files} />}
            {folds && (
              <button className="bm-more whole" aria-expanded onClick={() => setOpened(false)}>
                {t('Show less')}
                <Icon name="chevron" size={12} />
              </button>
            )}
          </div>
        )}
      </FileLinks.Provider>}
    </BotCard>
  )
}

/** What the bot that was asked did before it answered: fetched from its conversation when unfolded, and again each time while it is still at work. */
function AskWork({ askKey, name, live, upTo }: { askKey: string; name: string; live: boolean; /** The answer, once there is one. */ upTo: number }) {
  const [items, setItems] = useState<Item[] | null>(null)
  const [error, setError] = useState('')
  const [opened, setOpened] = useState(false)
  // Asked for when it is unfolded, and once more when that bot's turn ends or its answer arrives while it is: what was fetched as it
  // worked is not all of it.
  useEffect(() => {
    if (!opened) return
    let gone = false
    workOf(askKey).then(({ items }) => gone || (setItems(items), setError('')), (e) => gone || setError(e.message))
    return () => {
      gone = true
    }
  }, [askKey, opened, live, upTo])
  const outputs = new Map<string, string>()
  for (const { data } of items ?? []) if (data.type === 'function_call_output') outputs.set(data.call_id, data.output)
  const steps = (items ?? []).flatMap(({ id, data }) => {
    if (data.type === 'function_call') return data.name === 'message_bot' && !outputs.get(data.call_id)?.startsWith('Error:') ? [] : [<ToolStep key={id} call={data} output={outputs.get(data.call_id)} running={live} />]
    if (data.type === 'reasoning') return [<Step key={id} icon="thought" label={t('Thought')}><Markdown text={data.summary} /></Step>]
    if (data.type === 'web_search_call') {
      return [<Step key={id} icon="search" label={webSearch(data.action)} />]
    }
    return []
  })
  return (
    <div className="activity">
      <details className="step steps" onToggle={(e) => setOpened(e.currentTarget.open)}>
        <summary className="step-head">
          <Icon name="steps" size={14} />
          <span className="step-label">{items && steps.length ? t('What {name} did · {count, plural, one {# step} other {# steps}}', { name, count: steps.length }) : t('What {name} did', { name })}</span>
          <Icon name="chevron" size={12} />
        </summary>
        <div className="steps-body">
          {error ? <div className="faint">{error}</div> : !items ? <div className="faint">{t('Loading…')}</div> : steps.length ? steps : <div className="faint">{live ? t('Nothing yet.') : upTo ? t('{name} answered without using any tools.', { name }) : t('{name} used no tools.', { name })}</div>}
        </div>
      </details>
    </div>
  )
}

/**
 * What waits for the bot in this thread, under what it is doing now: each message is read in its
 * turn, unless it is taken back first or read now, as the bot works. When the bot was
 * stopped, or failed, they are held back until the owner writes or lets them go.
 */
function Waiting({ thread, bot, setError }: { thread: Thread; bot: Bot; setError: (message: string) => void }) {
  const waiting = useWaiting(thread)
  if (!waiting.length) return null
  const act = (doing: Promise<unknown>) => doing.catch((e) => setError(e.message))
  const running = thread.status === 'running'
  return (
    <div className="waiting" role="group" aria-label={t('Messages waiting for {name}', { name: bot.name })}>
      <div className="waiting-head">
        <span className="eyebrow">{thread.held ? t('Held back') : t('Waiting')}</span>
        <span className="faint grow">
          {thread.held
            ? t('{count, plural, one {{name} was stopped, so this waits until you write to it or let it go.} other {{name} was stopped, so these wait until you write to it or let them go.}}', { name: bot.name, count: waiting.length })
            : t('{count, plural, one {{name} reads this when it is done with what it is doing.} other {{name} reads these, one at a time, when it is done with what it is doing.}}', { name: bot.name, count: waiting.length })}
        </span>
        {thread.held && <button onClick={() => act(letGo(thread.id))}>{t('Resume')}</button>}
      </div>
      {waiting.map((w) => (
        <div key={w.id} className={`waiting-card ${w.now ? 'now' : ''}`}>
          <div className="waiting-body">
            <div className="eyebrow">{fromWhom(w.message)}{w.message.replyWanted ? ` · ${t('asks for a reply')}` : ''}{w.now ? ` · ${t('next')}` : ''}</div>
            <div className="waiting-text">{waitingText(w.message)}</div>
            {!!w.message.attachments?.length && <div className="faint">{w.message.attachments.map((a) => a.name).join(', ')}</div>}
          </div>
          {!w.now && (
            <button className="quiet" title={running ? t('Have {name} read it now, as it works', { name: bot.name }) : t('Have {name} read this one now', { name: bot.name })} onClick={() => act(sendNow(w.id))}>{t('Read now')}</button>
          )}
          {canTakeBack(w.message) && (
            <button className="icon" title={t('Take it back')} aria-label={t('Take this message back')} onClick={() => act(takeBack(w.id))}><Icon name="x" size={14} /></button>
          )}
        </div>
      ))}
    </div>
  )
}

const webSearch = (raw: unknown) => {
  const action = raw as { query?: string; url?: string } | null
  return action?.query ? t('Search “{query}”', { query: action.query }) : action?.url ? t('Read {site}', { site: site(action.url) }) : t('Search the web')
}

const bold = (inside: ReactNode) => <b>{inside}</b>

/** What the bot is thinking right now, as it is told. */
const Thinking = ({ text }: { text: string }) => <Step icon="thought" label={t('Thinking')}><Markdown text={text} live /></Step>

/** The bot is at it, with nothing to show for it yet. */
const Working = ({ bot, doing }: { bot: Bot; doing: string }) => <div className="working"><BotHead bot={bot} sign={false} className="bob" /> {doing || t('Working')}</div>

/**
 * How the bot got to its answer, in one line over it: what set the turn off, how many steps it
 * took and for how long. It unfolds to all of it, in order. While the bot is at it, the line says
 * what it said last and what it is doing.
 */
function HowLine({ line, bot, doing, thinking }: { line: TurnLine<ReactNode>; bot: Bot; doing: string; /** What it is thinking right now, when the line is the last thing in the conversation. */ thinking: string }) {
  const bots = useStore((s) => s.bots)
  const pref = usePrefs().expandSteps
  const [opened, setOpened] = useState<boolean | null>(null)
  // A message behind it that is looked for opens it, once each time it becomes the one sought.
  const sought = useContext(Sought)
  const target = sought && holds(line, sought) ? sought : 0
  const [met, setMet] = useState(0)
  if (target !== met) {
    setMet(target)
    if (target) setOpened(true)
  }
  const open = opened ?? pref
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!line.live) return
    setNow(Date.now())
    const tick = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(tick)
  }, [!!line.live])
  const live = line.live && liveParts(line, thinking ? t('Thinking') : doing, now, bold)
  const mark = lineMark(line)
  const other = 'bot' in mark ? bots.find((b) => b.id === mark.bot.id) : undefined
  return (
    <div className="activity how">
      <details className={`step steps${live ? ' live' : ''}`} open={open}>
        {/* Kept by the app rather than the browser, so that it also opens for a message that is looked for. */}
        <summary className="step-head" onClick={(e) => (e.preventDefault(), setOpened(!open))}>
          {live ? <BotHead bot={bot} sign={false} className="bob" /> : other ? <BotHead bot={other} /> : <Icon name={'icon' in mark ? mark.icon : 'agents'} size={14} />}
          {live ? (
            <span className="how-live">
              <span className="how-now">{live.now}</span>
              <span className="how-then">{live.then.join(' · ')}</span>
            </span>
          ) : (
            <span className="step-label">{lineParts(line, bold).map((part, i) => <Fragment key={i}>{i > 0 && ' · '}{part}</Fragment>)}</span>
          )}
          <Icon name="chevron" size={12} />
        </summary>
        {open && (
          <div className="steps-body">
            {line.pieces.map((piece) => (piece.is === 'words' ? <div key={piece.id} data-item={piece.id} className="how-said"><Markdown text={piece.text} /></div> : <Fragment key={`${piece.is}${piece.id}`}>{piece.node}</Fragment>))}
            {thinking && <Thinking text={thinking} />}
          </div>
        )}
      </details>
    </div>
  )
}

function Items({ items, running, openFile, bot, reactable, open, doing, partial }: { items: Item[]; running: boolean; openFile: OpenFile; bot: Bot; reactable: boolean; open: Question[]; /** What the bot waits for, when it does. */ doing: string; /** What it is thinking and writing right now. */ partial?: Partial }) {
  const { name } = bot
  // When each message was written: a proactive update says which day it goes back to.
  const written = useMemo(() => writtenAt(items), [items])
  // What stands on each message: the owner's emoji on the bot's replies, the bot's on what the owner said.
  const reactions = useMemo(() => reactionsOf(items), [items])
  const outputs = useMemo(() => {
    const map = new Map<string, string>()
    for (const { data } of items) if (data.type === 'function_call_output') map.set(data.call_id, data.output)
    return map
  }, [items])

  // How the subagents went, as the conversation says, for the ones older than the app was sent.
  const outcomes = useMemo(() => outcomesIn(items), [items])

  // What this bot asked another and what came back are drawn as one block, where the answer is.
  const { asks, within, replied } = useMemo(() => asksIn(items), [items])
  const runLines = useMemo(() => sentByRuns(items), [items])
  /** What runs of automations sent: no part of what the bot did here, so it is not drawn with its turns. */
  const fromRuns = useMemo(() => new Set(items.flatMap(({ id, data }) => (data.type === 'sent' && data.run ? [id] : []))), [items])
  // Likewise what it asked its owner (ask_user) and what they answered; what still waits is the card at the end.
  const asked = useMemo(() => questionsIn(items, open, running), [items, open, running])

  // Where the bot's own view of a long conversation begins: before it, it has a summary.
  const summary = useMemo(() => items.findLast((i) => i.data.type === 'summary')?.data as Extract<ItemData, { type: 'summary' }> | undefined, [items])

  // When each call came back, so a run of steps can say how long it took.
  const ended = useMemo(() => {
    const map = new Map<string, number>()
    for (const { data, createdAt } of items) if (data.type === 'function_call_output') map.set(data.call_id, createdAt)
    return map
  }, [items])

  // Everything the conversation draws, with what it is to its turn; which of it goes behind the turn's line is decided at the end.
  const pieces: Piece<ReactNode>[] = []
  const stays = (id: number, at: number, node: ReactNode) => pieces.push({ id, at, node, is: 'stays' })
  /** The subagents the steps so far started: a line of their own after the steps, once they are out of the tray. */
  let spawned: Spawned[] = []
  /** The step that started the last of them. */
  let spawnedIn = { id: 0, at: 0 }
  const flush = () => {
    if (spawned.length) pieces.push({ ...spawnedIn, node: <SubagentLine spawned={spawned} />, is: 'work' })
    spawned = []
  }
  let marked = false
  for (const { id, threadId, data, createdAt } of items) {
    if (data.type === 'function_call_output' || data.type === 'summary' || data.type === 'reaction') continue
    // A page stands for the call that showed it, files for the call that showed them, a message to another bot for the call that sent it, and an emoji on the owner's message for the call that put it there; the call is only listed when it failed.
    if (data.type === 'function_call' && (data.name === 'show_page' || data.name === 'save_artifact' || data.name === 'propose_artifact_entry' || data.name === 'show_files' || data.name === 'message_bot' || data.name === 'react') && !outputs.get(data.call_id)?.startsWith('Error:')) continue
    if (summary && !marked && id > summary.upTo) {
      marked = true
      flush()
      stays(
        -id,
        createdAt,
        <details key="summary" className="summarised">
          <summary><span>{t('Above here, the bot works from a summary')}</span><Icon name="chevron" size={12} /></summary>
          <Markdown text={summary.text} />
        </details>,
      )
    }
    // A question that was answered is drawn with its answer. The turn that asked it keeps what was sent, too, unless a run of an automation sent it.
    if (within.has(id) && !(data.type === 'sent' && !data.run)) continue
    const line = runLines.lines.get(id)
    if (line) {
      flush()
      stays(id, createdAt, <RunSentLine key={id} line={line} at={createdAt} botId={bot.id} />)
      continue
    }
    if (runLines.within.has(id)) continue
    const ask = asks.get(id)
    if (ask) {
      flush()
      const node = <AskBlock key={id} ask={ask} name={name} keptIn={threadId} />
      if (ask.answer) pieces.push({ id, at: createdAt, node, ...(ask.question && fromRuns.has(ask.question.id) ? { also: ask.question.id } : {}), is: 'cause', cause: { kind: 'bot', bot: ask.bot, how: 'answered' } })
      // What a run of an automation asked is no part of what the bot is doing here.
      else if (data.type === 'sent' && data.run) stays(id, createdAt, node)
      else pieces.push({ id, at: createdAt, node, is: 'sent', to: ask.bot })
      continue
    }
    // What the bot asked its owner is said to them, like a reply: it stands in the conversation, not among the steps. A call that failed asked nothing.
    // Answered, it is drawn with the answer; while it waits, it is the card at the end.
    if (asked.hidden.has(id)) continue
    const unanswered = asked.unanswered.get(id)
    if (unanswered) {
      flush()
      stays(id, createdAt, <AskedRecord key={id} id={id} questions={unanswered.questions} state={unanswered.state} />)
      continue
    }
    // A bot asking for a secret is answered in a card, where its owner types it. One that could not be asked is a step like any that failed.
    if (data.type === 'function_call' && isSecretAsk(data.name)) {
      const ask = secretAsk(data, outputs.get(data.call_id), running)
      if (ask.state !== 'failed') {
        flush()
        stays(id, createdAt, <SecretCard key={id} id={id} ask={ask} name={name} />)
        continue
      }
    }
    // A superpower the bot offers its owner is answered in a card, where they activate it, or deactivate it. One that showed no card is a step like any other.
    if (data.type === 'function_call' && isPowerOffer(data.name)) {
      const offer = powerOffer(data, outputs.get(data.call_id), running, bot.id, threadId)
      if (offer.state !== 'none') {
        flush()
        stays(id, createdAt, <OfferCard key={id} id={id} offer={offer} />)
        continue
      }
    }
    if (data.type === 'function_call') {
      const output = outputs.get(data.call_id)
      pieces.push({ id, at: ended.get(data.call_id) ?? createdAt, node: <ToolStep key={id} call={data} output={output} running={running} openFile={openFile} />, is: 'step', label: describe(data) })
      const made = spawnedBy(data, output)
      if (made) {
        spawned.push({ ...made, outcome: outcomes.get(made.id) })
        spawnedIn = { id, at: createdAt }
      }
      continue
    }
    if (data.type === 'reasoning') {
      if (data.summary) pieces.push({ id, at: createdAt, node: <Step key={id} icon="thought" label={t('Thought')}><Markdown text={data.summary} /></Step>, is: 'step', label: t('Thought') })
      continue
    }
    if (data.type === 'web_search_call') {
      const label = webSearch(data.action)
      pieces.push({ id, at: createdAt, node: <Step key={id} icon="search" label={label} />, is: 'step', label })
      continue
    }
    flush()
    if (data.type === 'message') {
      const start = (node: ReactNode) => pieces.push({ id, at: createdAt, node, is: 'start' })
      const cause = (node: ReactNode, cause: Cause) => pieces.push({ id, at: createdAt, node, is: 'cause', cause })
      if (data.role === 'assistant') {
        const on = reactionsOn(reactions, id)
        const reply = <Reply key={id} id={id} threadId={threadId} text={data.text} reactions={on} reactable={reactable} proactive={data.proactive} bot={bot} at={createdAt} written={written} />
        // One written unasked is no part of the turn before it.
        if (data.proactive) stays(id, createdAt, reply)
        else pieces.push({ id, at: createdAt, node: reply, is: 'words', text: data.text, kept: !!on.user })
      }
      // The owner's answer to something the bot asked them to allow: the card as they answered it, not their own words.
      else if (data.approval) start(<Answered key={id} id={id} at={createdAt} said={data.approval} botId={bot.id} />)
      // The owner's answers to what the bot asked them: the questions with what they chose, not the message they went as.
      else if (asked.answers.has(id)) start(<AskedRecord key={id} id={id} {...asked.answers.get(id)!} at={createdAt} reaction={reactionsOn(reactions, id).bot} name={name} />)
      else if (data.source === 'bot') cause(<BotMessage key={id} id={id} at={createdAt} from={data.bot ?? { id: '', name: t('Another bot') }} name={name} text={data.text} replyWanted={!!data.replyWanted} replied={replied} messageKey={data.key} files={data.attachments} keptIn={threadId} userSaid={data.userSaid} origin={data.origin} />, { kind: 'bot', bot: data.bot ?? { id: '', name: t('Another bot') }, how: data.replyWanted ? 'asked' : 'wrote' })
      else if (data.source === 'subagent' || data.source === 'automation') {
        const node = <Report key={id} id={id} at={createdAt} text={data.text} />
        const report = parseReport(data.text)
        // One that did not simply finish is for its owner to see.
        if (report?.status === 'completed') cause(node, { kind: report.kind === 'subagent' ? 'subagent' : 'run', title: report.name })
        else start(node)
      }
      // OpenKumi waking the bot once a superpower it offered was activated: its card says it all. It begins a turn all the same.
      else if (data.source === 'superpower') start(null)
      // OpenKumi waking the bot about work it follows: a line, since the work's card says the rest.
      else if (data.source === 'follow' && data.follow) cause(<FollowNoteLine key={id} id={id} note={data.follow} />, { kind: 'follow', words: followNoteWords(data.follow) })
      else if (data.source === 'follow') start(<div key={id} data-item={id} className="notice">{data.text.replace(/<\/?follow_update>/g, '').trim()}</div>)
      else if (data.source === 'parent') start(<div key={id} className="msg task"><div className="eyebrow">{t('Task')}</div>{data.text}</div>)
      else if (data.source === 'trigger' && channelRequest(data.text)) {
        // What its owner asked of the bot in a channel, with what was said there before it.
        const asked = channelRequest(data.text)!
        start(
          <div key={id} className="msg task">
            <div className="eyebrow">{t('Asked in #{channel}', { channel: asked.channel })}</div>
            {asked.request}
            {asked.before && (
              <details className="ch-before">
                <summary>{t('What was said there before')}<Icon name="chevron" size={12} /></summary>
                <div className="ch-before-text">{asked.before}</div>
              </details>
            )}
          </div>,
        )
      }
      else if (data.source === 'trigger') {
        const { prompt, change, heading } = runBrief(data.text)
        start(<div key={id} className="msg task"><div className="eyebrow">{t('Automation')}</div>{prompt}{change && <div className="watch-change"><div className="eyebrow">{heading}</div>{change}</div>}</div>)
      }
      else if (data.via === 'call') {
        // Said out loud, on a call: the voice passed it on, and read the answer out.
        start(
          <div key={id} data-item={id} className="said">
            <div className="via"><Icon name="phone" size={11} /> {t('On a call')}</div>
            <div className="msg user"><Markdown text={data.text} own /></div>
          </div>,
        )
      }
      else {
        // What the bot put on it, if anything, sits on its corner: on the words, or on the files when there are none.
        const reacted = reactionsOn(reactions, id).bot
        const badge = reacted && <BotReaction emoji={reacted} name={name} />
        const late = lateLine(data.late)
        if (!data.artifactId && !data.attachments?.length && !late) start(<div key={id} data-item={id} className={`msg user${reacted ? ' reacted' : ''}`}><Markdown text={data.text} own />{badge}</div>)
        else {
          start(
            <div key={id} data-item={id} className={`said${reacted && !data.text ? ' reacted' : ''}`}>
              {data.artifactId && <ArtifactLabel id={data.artifactId} />}
              {!!data.attachments?.length && <SentFiles threadId={threadId} files={data.attachments} />}
              {data.text && <div className={`msg user${reacted ? ' reacted' : ''}`}><Markdown text={data.text} own />{badge}</div>}
              {!data.text && badge}
              {late && <div className="via">{late}</div>}
            </div>,
          )
        }
      }
    } else if (data.type === 'notice') {
      stays(id, createdAt, <div key={id} className={`notice ${data.level}`}>{data.text}</div>)
    } else if (data.type === 'artifact') {
      stays(id, createdAt, <ArtifactCard key={id} item={id} card={data} />)
    } else if (data.type === 'page') {
      stays(id, createdAt, <div key={id} data-item={id}><PageFrame title={data.title} html={data.html} height={data.height} /></div>)
    } else if (data.type === 'shown') {
      // Files the bot showed: on its side, kept by this conversation. Its photos and videos are one gallery, anything else cards under it.
      const gallery = data.attachments.filter((f) => inGallery(f.type))
      const others = data.attachments.filter((f) => !inGallery(f.type))
      stays(
        id,
        createdAt,
        <div key={id} data-item={id} className="shown">
          {!!gallery.length && <Gallery threadId={threadId} files={gallery} />}
          {!!others.length && <SentFiles threadId={threadId} files={others} />}
        </div>,
      )
    } else if (data.type === 'sent') {
      const node = <BotMessage key={id} id={id} at={createdAt} to={data.to} name={name} text={data.text} replyWanted={data.replyWanted} answers={!!data.answers} replied={replied} messageKey={data.key} files={data.attachments} keptIn={data.threadId} withWords={!!data.userSaid} origin={data.origin} />
      if (data.run) stays(id, createdAt, node)
      else pieces.push({ id, at: createdAt, node, is: 'sent', to: data.to })
    } else if (data.type === 'call') {
      stays(id, createdAt, <CallRecord key={id} id={id} seconds={data.seconds} lines={data.lines} name={name} />)
    } else if (data.type === 'posted') {
      stays(id, createdAt, <PostedReport key={id} id={id} at={createdAt} data={data} botName={name} />)
    } else if (data.type === 'upload') {
      stays(id, createdAt, <UploadCard key={id} id={id} at={createdAt} upload={data} botId={bot.id} />)
    } else if (data.type === 'follow') {
      stays(id, createdAt, <FollowCard key={id} id={id} at={createdAt} follow={data} botId={bot.id} />)
    }
  }
  flush()
  const entries = inTurns(pieces, running)
  const last = entries.at(-1)
  const thinking = (running && partial?.reasoning) || ''
  // The line of the turn under way says what the bot is doing while it is the last thing here; with anything after it, that is said at the end.
  const said = !!last && 'line' in last && !!last.line.live
  return (
    <>
      {entries.map((entry) => ('line' in entry ? <HowLine key={entry.line.key} line={entry.line} bot={bot} doing={doing} thinking={entry === last ? thinking : ''} /> : <Fragment key={`${entry.piece.is}${entry.piece.id}`}>{entry.piece.node}</Fragment>))}
      {!said && (thinking ? <div className="activity"><Thinking text={thinking} /></div> : running && !partial?.text && <Working bot={bot} doing={doing} />)}
    </>
  )
}

/**
 * A reply of the bot's: under it, the owner's emoji on it, and, on hover, copying it and reacting to it.
 * One the bot wrote unasked (a proactive update) has a line over it that says so, and what it goes back to.
 */
function Reply({ id, threadId, text, reactions, reactable, proactive, bot, at, written }: { id: number; threadId: string; text: string; reactions: Reactions; reactable: boolean; proactive?: ProactiveMark; bot: Bot; at: number; written: (itemId: number) => number | undefined }) {
  return (
    <div data-item={id} className={`msg assistant${proactive ? ' proactive' : ''}`}>
      {proactive && <ProactiveLine mark={proactive} bot={bot} threadId={threadId} at={at} written={written} />}
      <Markdown text={text} />
      {!!proactive?.sources?.length && (
        <div className="pu-sources">
          {proactive.sources.map((source) => (
            <a key={source.url} className="pu-source" href={source.url} target="_blank" rel="noreferrer" title={source.url}><Icon name="globe" size={12} />{source.title}</a>
          ))}
        </div>
      )}
      <YourReaction id={id} threadId={threadId} standing={reactions.user} reactable={reactable} after={proactive?.thing && reactable && <StopFollowing botId={bot.id} thing={proactive.thing} stopped={!!proactive.stopped} />}>
        <CopyButton text={text} label={t('Copy reply')} />
      </YourReaction>
    </div>
  )
}

/** The line over a proactive update: whose it is, that nobody asked for it, the day of the message it goes back to (pressed, that message is shown), and when it was written. */
function ProactiveLine({ mark, bot, threadId, at, written }: { mark: ProactiveMark; bot: Bot; threadId: string; at: number; written: (itemId: number) => number | undefined }) {
  const back = goesBackTo(mark, written)
  const time = new Date(at)
  return (
    <div className="pu-line">
      <FaceHead bot={bot} size={20} />
      <span className="pu-what">{PROACTIVE_UPDATE}</span>
      {back && <><span aria-hidden>·</span><button className="pu-back" title={t('Show the message it goes back to')} onClick={() => navigate(bot.id, threadId, back.itemId)}>{back.text}</button></>}
      {mark.searched && <><span aria-hidden>·</span><span>{t('looked it up')}</span></>}
      <time className="pu-time" dateTime={time.toISOString()} title={moment(at)}>{String(time.getHours()).padStart(2, '0')}:{String(time.getMinutes()).padStart(2, '0')}</time>
    </div>
  )
}

/** Under a proactive update: has the bot stop following what it is about, so it is not raised again. */
function StopFollowing({ botId, thing, stopped }: { botId: string; thing: string; stopped: boolean }) {
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle')
  if (stopped) return <span className="pu-stopped"><Icon name="eyeOff" size={13} />{t('No longer following this')}</span>
  const stop = () => {
    setState('busy')
    stopFollowing(botId, thing).then(() => setState('idle'), () => setState('failed'))
  }
  return (
    <button className="pu-stop" disabled={state === 'busy'} title={t('It will not raise this again')} onClick={stop}>
      <Icon name="eyeOff" size={13} />{state === 'failed' ? t('Could not stop. Try again') : t('Stop following this')}
    </button>
  )
}

/** The ids of what is in the tray of the conversation shown: a turn's line waits until its own are all out of it. */
const InTray = createContext<ReadonlySet<string>>(new Set())

/** The message this conversation was opened for (found by searching, or the other end of a message between bots), by its id; 0 for none. */
const Sought = createContext(0)

/** How one is doing, at a glance: a spinner at work, a tick when done, "!" when it failed, a square when stopped. Undefined: not known. */
function SubagentMark({ state }: { state: SubagentState | undefined }) {
  if (state === 'running') return <span className="spinner run" aria-label={t('At work')} />
  if (state === 'done') return <span className="sub-mark done" aria-label={t('Done')}><Icon name="check" size={11} /></span>
  if (state === 'failed') return <span className="sub-mark failed" aria-label={t('Failed')}>!</span>
  if (state === 'stopped') return <span className="sub-mark stopped" aria-label={t('Stopped')}><i /></span>
  return <Icon name="agents" size={13} />
}

/** Words that say how they are doing, each in its colour: amber at work, red failed. */
function Words({ parts }: { parts: Part[] }) {
  return <>{parts.map((p, i) => <span key={i}>{i > 0 && ' · '}<span className={p.tone === 'run' ? 'run-word' : p.tone === 'bad' ? 'bad-word' : undefined}>{p.text}</span></span>)}</>
}

/**
 * The subagents and runs beneath this conversation as a strip of chips above the composer
 * (@openkumi/client/subagents): each says whether it is at work, done, failed or stopped. Click
 * one to open it, × to stop one at work, Hide to put away what is over. They leave by themselves
 * once the bot has finished a turn after them, and stay in the line their turn left further up.
 */
function Subagents({ list, current, setError }: { list: Thread[]; current: Thread; setError: (message: string) => void }) {
  const [hiding, setHiding] = useState(false)
  if (!list.length) return null
  const hide = () => {
    setHiding(true)
    Promise.all(list.map((t) => api('POST', `/api/threads/${t.id}/settle`))).catch((e) => setError(e.message)).finally(() => setHiding(false))
  }
  return (
    <div className="subagents">
      <span className="subagents-label">
        <Icon name="agents" size={14} />
        <Words parts={countWords(list)} />
      </span>
      <div className="chips">
        {list.map((one) => {
          const state = stateOf(one)
          return (
            <span key={one.id} className={`chip sub ${state} ${one.id === current.id ? 'active' : ''}`} title={state === 'running' ? t('{title}: at work', { title: one.title }) : t('{title}: {state}', { title: one.title, state: t(STATE_WORD[state]).toLowerCase() })}>
              <button className="chip-main" onClick={() => navigate(one.botId, one.id)}>
                <SubagentMark state={state} />
                {one.kind === 'automation' && <Icon name="clock" size={12} />}
                {one.kind === 'channel' && <ChannelTile size={14} />}
                <span className="chip-title">{one.title}</span>
              </button>
              {state === 'running' && (
                <button className="chip-x" title={t('Stop')} aria-label={t('Stop {title}', { title: one.title })} onClick={() => api('POST', `/api/threads/${one.id}/stop`).catch(() => {})}>
                  <Icon name="x" size={12} />
                </button>
              )}
            </span>
          )
        })}
      </div>
      {hideable(list) && (
        <button className="chip-hide" disabled={hiding} title={t('Put away the ones that are over')} onClick={hide}>
          {t('Hide')} <Icon name="x" size={11} />
        </button>
      )}
    </div>
  )
}

/**
 * The subagents a run of steps started, once none of them is in the tray: one line beside the
 * steps, which unfolds into a row for each. How an older one went is not among the threads the app
 * was sent (they are the last hour's): unfolding the line fetches it.
 */
function SubagentLine({ spawned }: { spawned: Spawned[] }) {
  const threads = useStore((s) => s.threads)
  const tray = useContext(InTray)
  const open = usePrefs().expandSteps
  if (spawned.some((s) => tray.has(s.id))) return null
  const found = spawned.map((s) => threads.find((t) => t.id === s.id))
  const words = lineWords(found.map((t, i) => (t ? stateOf(t) : spawned[i].outcome)))
  return (
    <div className="activity">
      <details className="step" open={open || undefined} onToggle={(e) => e.currentTarget.open && spawned.forEach((s, i) => !found[i] && loadThread(s.id).catch(() => {}))}>
        <summary className="step-head">
          <Icon name="agents" size={14} />
          <span className="step-label">{t('{count, plural, one {# subagent} other {# subagents}}', { count: spawned.length })}{words.length > 0 && ' — '}<Words parts={words} /></span>
          <Icon name="chevron" size={12} />
        </summary>
        <div className="sub-rows">
          {spawned.map((s, i) => {
            const thread = found[i]
            const state = thread ? stateOf(thread) : s.outcome
            return (
              <div key={s.id} className="sub-row">
                <SubagentMark state={state} />
                <span className={`sub-title ${state === 'running' || state === 'failed' ? 'strong' : ''}`}>{s.title}</span>
                {state && state !== 'running' && <span className={state === 'failed' ? 'bad-word' : 'faint'}>{thread && state === 'done' ? momentFromToday(thread.updatedAt) : t(STATE_WORD[state])}</span>}
                <SubagentLink id={s.id} />
              </div>
            )
          })}
        </div>
      </details>
    </div>
  )
}

/** Model and reasoning pickers that live in the composer, so they are one tap away. */
// The person's own words, in their language: the bot answers in the language it is written to.
const SUGGESTIONS = [
  t('Find today’s top tech headlines and summarize them'),
  t('Compare three laptops in parallel using subagents'),
  t('Remember that I like short answers with sources'),
]

/** What to do on a computer where no model was found. */
const TO_INSTALL = t('On the computer running OpenKumi, install one of these and sign in to it: Claude Code, Codex, Grok, Antigravity or OpenCode. Or run a local model there with Ollama or LM Studio.')
/** What to do where the bot's own model is gone: get it back, or put the bot on another. */
function whenGone(gone: ModelGone, bot: Bot) {
  const { title, fix, another } = goneWords(gone, bot.name)
  // What this thread runs on was chosen for it, so another model for the bot would not help here.
  if (gone.own) return { title, how: fix, action: t('Providers'), act: () => openSettings('providers', ...(gone.provider ? [gone.provider.id] : [])) }
  return { title, how: `${fix} ${t('Or pick another model under “Runs on” in {bot}’s settings.', { bot: bot.name })}`, action: another, act: () => (pointAt('bot-runs-on'), openSettings('bots', bot.id, 'bot')) }
}
const SetUpGuide = () => <a href="https://docs.openkumi.ai/setup/providers/" target="_blank" rel="noreferrer">{t('How to set one up')}</a>

interface Props {
  bot: Bot
  /** The bot's conversation (none until something is said), a subagent's thread, or an earlier conversation. */
  thread?: Thread
  /** A message to bring into view, or 0. */
  focus: number
  browserOpen: boolean
  toggleBrowser: () => void
  openNav: () => void
  /** Something is laid over the conversation (the settings, or the bot's browser filling the window), so it is not what its owner is looking at. */
  covered: boolean
}

export function Chat({ bot, thread, focus, browserOpen, toggleBrowser, openNav, covered }: Props) {
  const items = useStore((s) => (thread ? s.items[thread.id] : undefined))
  const older = useStore((s) => (thread ? !!s.older[thread.id] : false))
  const partial = useStore((s) => (thread ? s.partial[thread.id] : undefined))
  const threads = useStore((s) => s.threads)
  const channels = useStore((s) => s.channels)
  const provider = useStore((s) => s.providers).find((p) => p.id === bot.provider)
  const inFront = useInFront()
  const { noModel, gone } = useModelStanding(bot, thread, inFront)
  /** There is no model to answer, or this bot's is gone: nothing is sent, and what to do is said instead, with a button that leads there. */
  const stuck = noModel ? { title: t('Connect a model to start chatting.'), how: TO_INSTALL, action: t('Connect'), act: () => openSettings('providers') } : gone ? whenGone(gone, bot) : null
  const archived = !!thread?.archivedAt
  /** The bot's own conversation, as opposed to a subagent's thread or an earlier conversation. */
  const main = !thread || (!thread.parentId && !archived)
  // The owner reacts to the bot's replies in its own conversation, on a server that keeps reactions.
  const reactable = useStore((s) => canReact(thread, s.about))
  // What is written here stays until it is sent: after looking at a subagent or another bot, and after the app was closed.
  const place = main ? botPlace(bot.id) : thread.id
  const { text: draft } = useWriting(place)
  const setDraft = (text: string) => write(place, { text })
  const [error, setError] = useState('')
  const scroller = useRef<HTMLDivElement>(null)
  const stick = useRef(!focus)
  const input = useRef<EditorHandle>(null)
  const prefs = usePrefs()

  const running = thread?.status === 'running'
  const parent = thread?.parentId ? threads.find((t) => t.id === thread.parentId) : undefined

  // Files to send with the message, each on its way to the server from when it is picked.
  const files = usePending(place)
  const attach = (list: Iterable<File>) => {
    const chosen = [...list]
    if (!chosen.length) return
    if (files.length + chosen.length > MAX) setError(t('At most {max} files can go with one message.', { max: MAX }))
    addFiles(place, bot.id, picked(chosen))
    input.current?.focus()
  }
  const filePicker = useRef<HTMLInputElement>(null)
  /** Files are being dragged over the conversation. */
  const [dropping, setDropping] = useState(false)
  const canAttach = !archived
  const uploading = !ready(files)
  const sendable = files.some((f) => f.staged)

  // Speaking instead of typing: the words go into the draft as they are heard, where the cursor was.
  const listener = useListener()
  const cursor = useRef<number | null>(null)
  const dictating = useDictation(listener, (text, at) => ((cursor.current = at), setDraft(text)))
  const speaking = dictating.phase !== 'off'
  const startDictating = () => {
    const at = input.current?.selection() ?? { start: draft.length, end: draft.length }
    // That it was used, which the server cannot tell: only the words ever reach it, as a message like any other.
    note({ event: 'dictation started' })
    dictating.start(draft, at.start, at.end)
    input.current?.focus()
  }

  const connected = useStore((s) => s.connected)
  // What the bot asked, to answer on the card at the conversation's end; the composer writes an answer of one's own to it.
  const asking = useAsking(main ? thread : undefined, connected, setError)
  const writing = asking.writing ? asking.answering : null
  /** What the composer wrote can go: words for this question, or, on the last, something answered to send. */
  const answerable = !!writing && connected && !asking.sending && (!!writing.reply.written.trim() || (writing.last && writing.ready))
  /** The reader is far from the end, where the card is. */
  const [away, setAway] = useState(false)
  useEffect(() => {
    // Shows what is kept of the chat at once, then brings it up to date; again when the connection comes back.
    if (thread) openThread(thread.id).then(() => setError(''), (e) => setError(e.message))
  }, [thread?.id, connected])

  // A conversation in front of its owner is read: the server is told, so the bot's mark goes on every
  // device. What the bot says while they look at it is read as it comes, before it is drawn as new.
  // Not before what the bot last said is among what is shown: a conversation just opened is still being fetched.
  const fetched = !!thread && (items?.at(-1)?.id ?? 0) >= (thread.told ?? 0)
  const reading = !!thread && connected && inFront && !covered && fetched && unread(thread)
  useLayoutEffect(() => {
    if (reading && thread) void markRead(thread)
  }, [reading, thread?.id, thread?.told, thread?.flag?.at])

  // On touch devices focusing would pop up the keyboard on every navigation. Nor is the keyboard taken from
  // the window's search, when the conversation changes under it while it is open (started fresh, say).
  useEffect(() => {
    if (matchMedia('(hover: hover)').matches && !document.querySelector('.palette')) input.current?.focus()
  }, [thread?.id])

  // Earlier messages are fetched a page at a time as the reader nears the top. While they are put
  // in above, what was on screen is kept where it was.
  const [fetchingOlder, setFetchingOlder] = useState(false)
  const fetching = useRef(false)
  const anchor = useRef<{ first: number; height: number; top: number } | null>(null)
  const showOlder = (to?: number) => {
    const el = scroller.current
    if (!thread || !items?.length || !el || fetching.current) return
    fetching.current = true
    anchor.current = { first: items[0].id, height: el.scrollHeight, top: el.scrollTop }
    setFetchingOlder(true)
    loadOlder(thread.id, to)
      .then(
        (added) => !added && (anchor.current = null),
        (e) => ((anchor.current = null), setError(e.message)),
      )
      .finally(() => ((fetching.current = false), setFetchingOlder(false)))
  }

  // A message that was asked for (found by searching) is brought into view and marked for a moment.
  // If it is older than what is held, everything back to it is fetched first.
  const first = items?.[0]?.id
  useEffect(() => {
    if (!focus || !items) return
    if (older && !items.some((i) => i.id === focus)) return showOlder(focus)
    const found = scroller.current?.querySelector(`[data-item="${focus}"]`)
    if (!found) return
    stick.current = false
    found.scrollIntoView({ block: 'center' })
    found.classList.add('found')
    const fade = setTimeout(() => found.classList.remove('found'), 2400)
    return () => clearTimeout(fade)
  }, [focus, first, thread?.id])

  // Follow new output only while the reader is already at the bottom.
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    const kept = anchor.current
    if (kept && first !== kept.first) {
      anchor.current = null
      el.scrollTop = kept.top + el.scrollHeight - kept.height
    } else if (stick.current) el.scrollTop = el.scrollHeight
    // A first page too short to scroll could never reach the top by scrolling.
    if (older && el.scrollHeight <= el.clientHeight) showOlder()
  }, [items, partial])

  // The conversation area changes height when the browser docks or the keyboard opens.
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const observer = new ResizeObserver(() => {
      if (stick.current) el.scrollTop = el.scrollHeight
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // The card with what the bot asked changes height as its questions go by: kept in view while the reader is at it.
  useLayoutEffect(() => {
    const el = scroller.current
    if (el && asking.answering && !away) el.scrollTop = el.scrollHeight
  }, [asking.answering?.at, asking.writing])

  // Words that were spoken in leave the cursor after them, in view.
  useLayoutEffect(() => {
    if (cursor.current === null) return
    input.current?.place(cursor.current)
    cursor.current = null
  }, [draft])

  /** Files of a message that is on its way, so a message sent right after it does not take them again. */
  const going = useRef(new Set<string>())
  const submit = async (value = draft) => {
    const text = value.trim()
    // The files go once they are all on the server; any that failed stay behind in the composer.
    const attached = files.filter((f) => f.staged && !going.current.has(f.id))
    if ((!text && !attached.length) || uploading || !connected || stuck) return
    const ids = attached.map((f) => f.id)
    ids.forEach((id) => going.current.add(id))
    if (dictating.failure?.code === 'interrupted') dictating.dismiss()
    const there = whereWritten(place)
    setDraft('')
    setError('')
    stick.current = true
    try {
      // What is said to the bot goes to its one conversation, which begins with the first message.
      await api('POST', main ? `/api/bots/${bot.id}/messages` : `/api/threads/${thread.id}/messages`, { text, attachments: attached.map((f) => f.staged) })
      sent(place, ids)
    } catch (e: any) {
      setError(e.message)
      // Back in front of whatever was written there since, so neither is lost.
      there((now) => putBack({ text, tags: [] }, now))
    } finally {
      ids.forEach((id) => going.current.delete(id))
    }
  }

  // Sets the conversation aside and begins an empty one. It is kept, and can be continued from the earlier conversations.
  // The bot's own conversation is shown at once (not once the server answered, which would pull the window back to
  // it from an earlier conversation opened meanwhile); the empty one takes its place when the server says it began.
  const startFresh = () => (navigate(bot.id), api('POST', `/api/bots/${bot.id}/fresh`).then(() => setError(''), (e) => setError(e.message)))
  const resume = () => api('POST', `/api/threads/${thread!.id}/resume`).then(() => navigate(bot.id), (e) => setError(e.message))
  const earlier = threads.some((t) => t.botId === bot.id && !t.parentId && t.archivedAt)
  // The subagents and runs at work beneath the conversation, or done and not taken in yet; a turn's line waits until its own are out of here.
  const tray = thread ? trayOf(threads, rootOf(threads, thread)) : []
  const trayKey = tray.map((t) => t.id).join()
  const inTray = useMemo(() => new Set(trayKey ? trayKey.split(',') : []), [trayKey])
  const [historyOpen, setHistoryOpen] = useState(false)
  // Asked for from the window's search (⌘K), while this conversation is in view and can be written in: bumped to open the model picker.
  const [modelAsked, setModelAsked] = useState(0)
  useChatActions(!covered && canAttach ? bot.id : '', (action) => (action === 'model' ? setModelAsked((n) => n + 1) : filePicker.current?.click()))
  const openFile = (path: string) => openSettings('bots', bot.id, 'workspace', ...path.split('/'))

  // A reply's link to a page the bot saved opens that page; a link to any other of its files opens it in Files.
  const [saved, setSaved] = useState<{ title: string; html: string } | null>(null)
  const openLink = (path: string) => {
    if (!/\.html?$/i.test(path)) return openFile(path)
    api<{ content: string; binary: boolean }>('GET', `/api/bots/${bot.id}/file?path=${encodeURIComponent(path)}`).then(
      (file) => (file.binary ? openFile(path) : setSaved({ title: path.split('/').pop()!, html: file.content })),
      (e) => setError(e.message),
    )
  }
  // Where "back" leads: from a run to its automation, from a subagent to whoever started it, from
  // an earlier conversation to the current one.
  const artifacts = useStore(s => !!s.artifacts)
  const automation = useStore((s) => (thread?.automationId ? s.automations.find((a) => a.id === thread.automationId) : undefined))
  const back = parent ? { to: parent, label: parent.kind === 'subagent' ? t('Back to {title}', { title: parent.title }) : t('Back to the conversation') } : archived ? { to: null, label: t('Back to the current conversation') } : null
  const goBack = () => {
    if (automation) return openAutomations(automation.id)
    if (back?.to && back.to.id !== mainThread(threads, back.to.botId)?.id) return navigate(back.to.botId, back.to.id)
    navigate(back?.to?.botId ?? bot.id)
  }

  return (
    <div
      className={`parts ${dropping ? 'dropping' : ''}`}
      // Files dropped anywhere on the conversation go with the next message.
      onDragOver={(e) => {
        if (!canAttach || !e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'copy'
        setDropping(true)
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setDropping(false)}
      onDrop={(e) => {
        if (!canAttach || !e.dataTransfer.files.length) return
        e.preventDefault()
        setDropping(false)
        attach(e.dataTransfer.files)
      }}
    >
      {dropping && <div className="drop-hint"><Icon name="plus" size={20} /> {t('Drop files to send them to {name}', { name: bot.name })}</div>}
      <header>
        <button className="icon menu" aria-label={t('Menu')} onClick={openNav}><Icon name="menu" size={18} /></button>
        {back && (
          <button className="icon" title={automation ? t('Back to the automation') : back.label} aria-label={automation ? t('Back to the automation') : back.label} onClick={goBack}>
            <Icon name="back" />
          </button>
        )}
        <div className="heading">
          <span className="title">{main ? bot.name : thread.title}</span>
          {!main && <span className="faint">{archived ? t('Earlier conversation · {day}', { day: day(thread.createdAt) }) : thread.kind === 'automation' ? t('Run of an automation · {day} · {name}', { day: day(thread.createdAt), name: bot.name }) : thread.kind === 'channel' ? t('In {channel} · {day} · {name}', { channel: channelOfThread(channels, thread.channelId), day: day(thread.createdAt), name: bot.name }) : bot.name}</span>}
        </div>
        {main && (
          <>
            {artifacts && <button className="icon" title={t('New artifact')} aria-label={t('New artifact')} onClick={() => openArtifact('new', bot.id)}><Icon name="layers" size={17} /></button>}
            <CallButton bot={bot} setError={setError} />
            <History bot={bot} open={historyOpen} setOpen={setHistoryOpen} />
            <button className="icon" title={t('Start fresh')} aria-label={t('Start fresh')} disabled={running || !items?.length} onClick={startFresh}><Icon name="compose" size={17} /></button>
          </>
        )}
        <button className="icon" title={t('Bot settings')} aria-label={t('Settings for {name}', { name: bot.name })} onClick={() => openSettings('bots', bot.id)}>
          <Icon name="sliders" size={17} />
        </button>
        <button className={`icon ${browserOpen ? 'on' : ''}`} title={t('Browser')} aria-label={t('Toggle browser')} aria-pressed={browserOpen} onClick={toggleBrowser}>
          <Icon name="globe" size={17} />
        </button>
      </header>

      <div
        className="scroller"
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
          const far = el.scrollHeight - el.scrollTop - el.clientHeight > 240
          if (far !== away) setAway(far)
          if (older && el.scrollTop < 600) showOlder()
        }}
      >
        <FileLinks.Provider value={openLink}>
        <div className="column">
          {older && (
            <div className="older">
              {fetchingOlder ? <span className="spinner" aria-label={t('Loading earlier messages')} /> : <button className="quiet" onClick={() => showOlder()}>{t('Show earlier messages')}</button>}
            </div>
          )}
          {main && (!thread || items?.length === 0) && (
            <div className="empty">
              <div className="empty-mascot"><Mascot look={bot.look} emoji={bot.emoji} live /></div>
              <h1>{bot.name}</h1>
              {bot.choosingLook && <p className="faint">{t('Choosing its look…')}</p>}
              {provider?.connected && !stuck ? (
                <>
                  {prefs.suggestions && (
                    <div className="suggestions">
                      {(firstPrompts(bot.templateId, bot.superpowers) ?? SUGGESTIONS).map((s) => <button key={s} onClick={() => submit(s)}>{s}</button>)}
                    </div>
                  )}
                  {/* After starting fresh: where the conversation went. */}
                  {earlier && <button className="quiet" onClick={() => setHistoryOpen(true)}><Icon name="history" size={14} /> {t('Earlier conversations')}</button>}
                </>
              ) : (
                <>
                  <p>{stuck?.title ?? t('Connect a model to start chatting.')}</p>
                  {stuck && <p className="empty-how">{stuck.how} <SetUpGuide /></p>}
                  <button className="primary" onClick={stuck?.act ?? (() => openSettings('providers'))}>{stuck?.action ?? t('Connect')}</button>
                </>
              )}
            </div>
          )}
          {items && <InTray.Provider value={inTray}><Sought.Provider value={focus}><Items items={items} running={running} openFile={openFile} bot={bot} reactable={reactable} open={asking.questions} doing={(thread && waitingFor(items, threads, thread)) ?? ''} partial={partial} /></Sought.Provider></InTray.Provider>}
          {running && !items && <Working bot={bot} doing="" />}
          {partial?.text && <div className="msg assistant"><Markdown text={partial.text} live /></div>}
          {thread && <Waiting thread={thread} bot={bot} setError={setError} />}
          {/* What the bot asked, to answer by choosing: after what the bot is saying and what waits for it: the last thing in the conversation until it is answered, written to, or cleared. */}
          {main && thread && <Questions bot={bot} thread={thread} asking={asking} connected={connected} setError={setError} writeOwn={() => input.current?.focus()} />}
          {error && <div className="notice error">{error}</div>}
        </div>
        </FileLinks.Provider>
      </div>
      {saved && <PageViewer title={saved.title} html={saved.html} close={() => setSaved(null)} />}

      <footer>
        <div className="column">
          {thread && <Subagents list={tray} current={thread} setError={setError} />}
          {archived ? (
            <div className="set-aside">
              <span className="grow">{t('This is an earlier conversation with {name}. It can be read, and continued in place of the current one.', { name: bot.name })}</span>
              <button onClick={resume}>{t('Continue this one')}</button>
            </div>
          ) : (
          <>
          {/* The card with what the bot asked is in the conversation: a way back to it, from further up. */}
          {main && asking.answering && away && (
            <button className="to-questions" onClick={() => scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' })}>
              <Icon name="arrow" size={13} />
              {asking.questions.length > 1 ? t('Answer {name} · {count} questions', { name: bot.name, count: asking.questions.length }) : t('Answer {name}', { name: bot.name })}
            </button>
          )}
          {/* Only what the bot said it cannot go on without, when it asked nothing to choose from. It stays until its owner writes, or clears it here. */}
          {/* What the bot waits for the owner's yes to: one card at a time, until nothing waits. */}
          {main && thread && openApprovals(thread).length > 0 && <Approvals bot={bot} thread={thread} connected={connected} setError={setError} />}
          {main && thread?.flag?.kind === 'answer' && !openQuestions(thread).length && !thread.flag.approval && (
            <div className="needs-you" role="status">
              <span className="grow">{richText('<b>{name} needs you:</b> {reason}', { name: bot.name, reason: thread.flag.reason, b: (s) => <strong>{s}</strong> })}</span>
              <button title={t('Clear this without answering')} onClick={() => clearFlag(thread.id).catch((e) => setError(e.message))}>{t('Clear')}</button>
            </div>
          )}
          {/* In an empty conversation this is said in the middle of it. */}
          {stuck && !!items?.length && (
            <div className="needs-you no-model" role="status">
              <span className="grow"><strong>{stuck.title}</strong> {stuck.how} <SetUpGuide /></span>
              <button onClick={stuck.act}>{stuck.action}</button>
            </div>
          )}
          <div className="composer">
            <DictationFailed dictating={dictating} />
            {/* The files of the message being written wait, out of sight: an answer goes without them. */}
            {!writing && <Tray files={files} remove={(id) => removeFile(place, id)} />}
            <WritingAnswer asking={asking} />
            <MessageEditor
              ref={input}
              value={writing ? writing.reply.written : draft}
              onChange={writing ? writing.write : setDraft}
              // While it listens, the words are the microphone's to write.
              readOnly={speaking}
              placeholder={writing ? t('Your own answer…') : speaking ? t('Listening…') : !connected ? t('Offline. You can send once the connection is back.') : stuck ? stuck.title : thread?.kind === 'subagent' ? t('Message this subagent') : thread?.kind === 'automation' || thread?.kind === 'channel' ? t('Message this run') : t('Message {name}', { name: bot.name })}
              label={writing ? t('Your own answer…') : t('Message')}
              enterSends={prefs.enterSends}
              // Files pasted (a screenshot, a picture copied from a page, a file copied in Finder) are attached; an answer goes without them.
              onFiles={writing ? undefined : attach}
              onKey={(e) => {
                if (e.key !== 'Escape') return false
                if (speaking) dictating.cancel()
                else if (writing) asking.setWriting(false)
                else return false
                return true
              }}
              onSubmit={() => {
                // An answer of one's own goes on to the next question, or, after the last, with the others: when the button would.
                if (writing) return void (answerable && asking.next())
                // While it listens, the last words go in first.
                if (speaking) dictating.finish((text) => submit(text))
                else submit()
              }}
            />
            <div className="composer-bar">
              {!writing && (
                <button className="icon attach" title={t('Attach files')} aria-label={t('Attach files')} onClick={() => filePicker.current?.click()}>
                  <Icon name="plus" size={18} />
                </button>
              )}
              {main && !writing && !speaking && (
                <button className="icon" title={t('Ask about the screen')} aria-label={t('Ask about the screen')} onClick={() => void desktop.screen.open(bot.id)}>
                  <Icon name="area" size={18} />
                </button>
              )}
              <input ref={filePicker} type="file" multiple hidden onChange={(e) => (attach(e.target.files ?? []), (e.target.value = ''))} />
              <span className="grow" />
              {speaking && listener ? (
                <Listening dictating={dictating} listener={listener} />
              ) : (
                <>
                  <ModelPicker bot={bot} opened={modelAsked} />
                  {listener && !writing && <MicButton start={startDictating} />}
                </>
              )}
              {running && (
                <button className="send stop" title={t('Stop')} aria-label={t('Stop')} onClick={() => api('POST', `/api/threads/${thread.id}/stop`).catch((e) => setError(e.message))}>
                  <Icon name="stop" size={18} />
                </button>
              )}
              {writing ? (
                <button
                  className="send"
                  title={!connected ? t('Offline') : !writing.last ? t('Next') : asking.questions.length > 1 ? t('Send answers') : t('Send answer')}
                  aria-label={!writing.last ? t('Next') : asking.questions.length > 1 ? t('Send answers') : t('Send answer')}
                  disabled={!answerable}
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={asking.next}
                >
                  <Icon name="up" size={18} />
                </button>
              ) : (!running || draft.trim() || sendable) && (
                // Not taking focus keeps the phone keyboard up after sending.
                <button
                  className="send"
                  title={!connected ? t('Offline') : stuck ? stuck.title : uploading ? t('Waiting for the files') : t('Send')}
                  aria-label={t('Send')}
                  disabled={(!draft.trim() && !sendable && !speaking) || uploading || !connected || !!stuck}
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => (speaking ? dictating.finish((text) => submit(text)) : submit())}
                >
                  <Icon name="up" size={18} />
                </button>
              )}
            </div>
          </div>
          </>
          )}
        </div>
      </footer>
    </div>
  )
}
