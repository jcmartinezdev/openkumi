// A channel: a place on this computer where people and their bots post messages and files
// (@openkumi/client/channels). It has no model and is not a bot. What people and bots post reads as
// one stream (streamOf), and a message can say which one it answers. Only a bot's owner can set it
// to work here, by mentioning it; anyone else's bot can be named, and that starts nothing. Nothing
// posted is ever taken away: a channel can only be archived, which makes it read-only for everyone.
import { type ReactNode, lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Bot, Channel, ChannelBot, ChannelFile, ChannelFileEntry, ChannelFileVersion, ChannelMention, ChannelMessage, ItemData, PersonCard } from '@openkumi/shared'
import {
  type MentionChoice,
  addBot,
  askedWords,
  authorName,
  botOf,
  byFolder,
  createChannel,
  decline,
  fileName,
  fileText,
  fileVersions,
  hideChannel,
  inALine,
  invite,
  join,
  loadBackTo,
  leave,
  lineWords,
  listFiles,
  loadOlderMessages,
  markSeen,
  nameable,
  ownerWord,
  personName,
  post,
  readingMinutes,
  removeBot,
  replyMention,
  setArchived,
  sendingStarts,
  shareFile,
  streamOf,
  useChannel,
  useChannelLists,
  useChannelMessages,
  useMe,
  useMentionMenu,
  useNewFrom,
  useOlderMessages,
  usePeople,
  withMentions,
} from '@openkumi/client/channels'
import { useReplying, useWriting, write, writingAt } from '@openkumi/client/drafts'
import { channelPlace } from '@openkumi/client/unsent'
import { type Draft, type Named, EMPTY, begun, brought, edited, leadWith, putBack, sameMention, tagged, tagsOf, toSend, typedAt, unbegun, untagged } from '@openkumi/client/tags'
import { moment, momentFromToday } from '@openkumi/client/automations'
import { literalRanges, within } from '@openkumi/client/markdown'
import { cardTime } from '@openkumi/client/asks'
import { kindOfFile, kindInWords, tagOf } from '@openkumi/client/workspace'
import { sizeOf } from '@openkumi/client/attachments'
import { useDictation } from '@openkumi/client/dictation'
import { note } from '@openkumi/client/telemetry'
import { locale, richText, t, tx } from '@openkumi/client/i18n'
import { DictationFailed, Listening, MicButton, useListener } from './Dictation'
import { day } from './History'
import { Icon } from './Icon'
import { CopyButton, FileLinks, Markdown, type Mention, markOf } from './Markdown'
import { type EditorHandle, MessageEditor } from './MessageEditor'
import { BotHead, FaceHead } from './Mascot'
import { Dialog } from './Modals'
import { usePrefs } from './prefs'
import { Switch } from './settingsUi'
import { OtherFile, SoundPlayer, TableView, VideoPlayer, useBlob } from './Preview'
import { Avatar } from './Switcher'
import { download, loadThread, navigate, openChannel, showsChannel, stateNow, useStore } from './store'
import { useInFront } from './useInFront'

const PdfPages = lazy(() => import('./PdfPages'))

const at = (id: string) => `/api/channels/${encodeURIComponent(id)}`
const fileAddress = (id: string, path: string, version?: string) => `${at(id)}/file?path=${encodeURIComponent(path)}${version ? `&version=${version}` : ''}`

/** A channel's # tile, where a bot would have its head. */
export function ChannelTile({ size = 20 }: { size?: number }) {
  return <span className="ch-tile" style={{ width: size, height: size }} aria-hidden><Icon name="hash" size={Math.round(size * 0.62)} /></span>
}

/** A bot of a channel's head: from its card, so anyone's bot is drawn, and one that left still is. */
function CardHead({ bot, className }: { bot?: Pick<ChannelBot, 'look' | 'emoji'>; className?: string }) {
  return bot ? <BotHead bot={bot} className={className} /> : <span className="avatar"><Icon name="bot" size={12} /></span>
}

/** The faces of who is in a channel, people first, as its header shows them. */
function Faces({ channel, open }: { channel: Channel; open: () => void }) {
  const people = channel.people.filter((p) => p.state === 'joined')
  const bots = channel.bots.filter((b) => !b.removedAt)
  const shown = [...people.map((p) => ({ key: `p:${p.person}`, face: <Avatar name={p.person} size={20} /> })), ...bots.map((b) => ({ key: `b:${b.owner}:${b.id}`, face: <BotHead bot={b} sign={false} /> }))]
  return (
    <button className="ch-faces" title={t('Who is in it')} aria-label={t('Who is in #{channel}: {people, plural, one {# person} other {# people}}, {bots, plural, one {# bot} other {# bots}}', { channel: channel.name, people: people.length, bots: bots.length })} onClick={open}>
      {shown.slice(0, 6).map((s) => <span key={s.key} className="ch-face">{s.face}</span>)}
      {shown.length > 6 && <span className="ch-more">+{shown.length - 6}</span>}
    </button>
  )
}

/** What a person wrote, as Markdown, with the @names in it drawn apart; one that names this person is lit. */
function WithMentions({ channel, message, me, people }: { channel: Channel; message: Pick<ChannelMessage, 'text' | 'mentions'>; me: string; people: PersonCard[] }) {
  const { text, named } = useMemo(() => {
    const named: Mention[] = []
    // A name written in code or in a link's address is left as it is written.
    const literal = literalRanges(message.text, true)
    let at = 0
    const parts = withMentions(channel, message, people).map((part) => {
      const from = at
      at += part.text.length
      if (!part.mention || within(literal, from)) return part.text
      named.push({ text: part.text, me: part.mention.kind === 'person' && part.mention.person === me })
      return markOf(named.length - 1)
    })
    return { text: parts.join(''), named }
  }, [channel, message, me, people])
  return <Markdown text={text} own mentions={named} />
}

/** A file a message names: opened in the channel's files, as it was when it was posted. */
export function FileChip({ channelId, file, note }: { channelId: string; file: ChannelFile; note?: string }) {
  const folder = file.path.includes('/') ? file.path.slice(0, file.path.lastIndexOf('/') + 1) : ''
  return (
    <button className="ch-file" title={t('Open {path} in the channel’s files', { path: file.path })} onClick={() => openChannel(channelId, true, file.path)}>
      <FileTag path={file.path} />
      <span className="ch-file-text">
        <b>{fileName(file.path)}</b>
        <small>{note ?? (folder ? t('In {folder} · {size}', { folder, size: sizeOf(file.size) }) : sizeOf(file.size))}</small>
      </span>
    </button>
  )
}

/** A file's kind as a small coloured tag, as the mockups show it: red for a PDF, green for a picture. */
function FileTag({ path }: { path: string }) {
  const kind = kindOfFile(path)
  return <span className={`ch-tag ${kind}`}>{tagOf(path) || t('FILE')}</span>
}

/** The time of day something was posted, as the app's cards say it: 14:05. */
const clockOf = (time: number) => {
  const d = new Date(time)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** What stands for whoever posted something: a person's letter, or a bot's head holding its sign. */
function Face({ channel, author, size }: { channel: Channel; author: ChannelMessage['author']; size: number }) {
  if (author.kind === 'person') return <Avatar name={author.person} size={size} />
  const bot = botOf(channel, author.owner, author.botId)
  return bot ? <FaceHead bot={bot} size={size} /> : <CardHead />
}

/** A post's words, folded to a few lines when they run long, so that one long post does not push the rest of the channel away. */
function Words({ text, children }: { text: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [long, setLong] = useState(false)
  const [whole, setWhole] = useState(false)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    // Folded only when there is a good deal more: a line or two over is shown as it is.
    const measure = () => setLong(el.scrollHeight > parseFloat(getComputedStyle(el).fontSize) * FOLD_EM * 1.4)
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [text])
  const minutes = readingMinutes(text)
  const fold = () => {
    setWhole(!whole)
    // Folded again from far down, the post is still what is looked at.
    if (whole) requestAnimationFrame(() => box.current?.closest('.ch-post')?.scrollIntoView({ block: 'nearest' }))
  }
  return (
    <>
      {/* A link in the part that is folded away, reached with the keyboard, shows it all. */}
      <div ref={box} className={`ch-words${long && !whole ? ' cut' : ''}`} onFocus={() => long && !whole && setWhole(true)}>{children}</div>
      {long && (
        <button className={`bm-more${whole ? ' whole' : ''}`} aria-expanded={whole} onClick={fold}>
          {whole ? t('Show less') : minutes ? t('Read the rest · {minutes} min', { minutes }) : t('Read the rest')}
          <Icon name="chevron" size={12} />
        </button>
      )}
    </>
  )
}
/** How much of a long post is shown before it is asked for whole, in ems: .ch-words.cut in styles.css. */
const FOLD_EM = 13

/**
 * One message, a person's or a bot's alike: whose face it is, their name and the time, what it
 * answers, what it says and its files. Posted right after another of theirs (not `first`), it goes
 * without the face and the name, and its time shows when pointed at.
 */
function Message({ channel, message, first, me, people, answer, jump }: { channel: Channel; message: ChannelMessage; first: boolean; me: string; people: PersonCard[]; answer?: (message: ChannelMessage) => void; jump: (id: number) => void }) {
  const { author, reply } = message
  const name = authorName(channel, author, me, people)
  const ownBot = useStore((s) => (author.kind === 'bot' && author.owner === me ? s.bots.find((b) => b.id === author.botId) : undefined))
  const time = <span className="ch-time" title={[new Date(message.at).toLocaleString(locale()), askedWords(message, me, people)].filter(Boolean).join(' · ')}>{clockOf(message.at)}</span>
  return (
    <div data-message={message.id} className={`msg ch-post ${first ? 'first' : ''}`}>
      {first ? <span className="ch-post-face"><Face channel={channel} author={author} size={34} /></span> : time}
      <div className="ch-post-body">
        {first && (
          <div className="ch-who">
            <b>{name}</b>
            {author.kind === 'bot' && author.owner !== me && <span>{ownerWord(author.owner, me, people)}</span>}
            {time}
            {message.asked?.via === 'automation' && <span className="ch-auto" title={t('From an automation')} role="img" aria-label={t('From an automation')}><Icon name="clock" size={12} /></span>}
          </div>
        )}
        {reply && (
          <button className="ch-reply" title={t('Show the message it answers')} onClick={() => jump(reply.id)}>
            <Icon name="undo" size={12} />
            <span><b>{authorName(channel, reply.author, me, people)}</b> {inALine(reply.text)}</span>
          </button>
        )}
        {message.text && (
          <Words text={message.text}>
            {/* A link in a bot's post to a file is to the bot's own workspace, which is not this channel's: it opens nothing here. */}
            {author.kind === 'bot' ? <FileLinks.Provider value={null}><Markdown text={message.text} /></FileLinks.Provider> : <WithMentions channel={channel} message={message} me={me} people={people} />}
          </Words>
        )}
        {message.files.length > 0 && <div className="ch-files">{message.files.map((f) => <FileChip key={f.path} channelId={channel.id} file={f} />)}</div>}
      </div>
      <div className="ch-acts">
        {answer && <button className="icon small" title={t('Reply')} aria-label={t('Reply to {name}', { name })} onClick={() => answer(message)}><Icon name="undo" size={14} /></button>}
        {message.text && <CopyButton text={message.text} />}
        {ownBot && <button className="icon small" title={t('Open {name}’s conversation', { name: ownBot.name })} aria-label={t('Open {name}’s conversation', { name: ownBot.name })} onClick={() => navigate(ownBot.id)}><Icon name="message" size={14} /></button>}
      </div>
    </div>
  )
}

/** "Family Manager is working · asked by you": a run of this person's bot that their mention in this channel started. */
function Working({ channel }: { channel: Channel }) {
  const threads = useStore((s) => s.threads)
  const bots = useStore((s) => s.bots)
  const runs = threads.filter((t) => t.kind === 'channel' && t.channelId === channel.id && t.status === 'running')
  if (!runs.length) return null
  return (
    <>
      {runs.map((run) => {
        const bot = bots.find((b) => b.id === run.botId)
        return (
          <button key={run.id} className="ch-working" title={t('Open what it is doing')} onClick={() => navigate(run.botId, run.id)}>
            <span className="spinner run" />
            {bot && <BotHead bot={bot} sign={false} className="bob" />}
            <span>{richText('<b>{name}</b> is working · asked by you', { name: bot?.name ?? run.botId, b: (s) => <b>{s}</b> })}</span>
          </button>
        )
      })}
    </>
  )
}

/** A file being shared from the composer: on its way to the channel's files, or there. */
interface Sharing {
  key: string
  name: string
  file?: ChannelFile
  error?: string
}

/**
 * Where people write in a channel. There is no model to pick: a channel has none. The @ menu
 * names people and bots, as many as wanted; only this person's own bots start working when named,
 * which is said beside the send button before anything is sent.
 */
function Composer({ channel, me, people, reply, setReply, onSent, setError }: { channel: Channel; me: string; people: PersonCard[]; /** The message being answered. */ reply: ChannelMessage | null; setReply: (message: ChannelMessage | null) => void; onSent: () => void; setError: (message: string) => void }) {
  const ownBots = useStore((s) => s.bots)
  const connected = useStore((s) => s.connected)
  const prefs = usePrefs()
  // What is written here stays until it is sent: after going to a bot and back, and after the app was closed.
  const here = channelPlace(channel.id)
  const kept = useWriting(here)
  // Who can be named here, and who is: by a tag, or by a whole name just written.
  const who = useMemo(() => nameable(channel, me, people), [channel, me, people])
  // In a draft from before, those it names are looked up again: a bot may have left the channel since.
  const draft = useMemo<Draft>(() => (kept.before && who.length ? brought(kept, who) : kept), [kept, who])
  const { text } = draft
  const [sharing, setSharing] = useState<Sharing[]>([])
  const [picked, setPicked] = useState(0)
  const input = useRef<EditorHandle>(null)
  const filePicker = useRef<HTMLInputElement>(null)
  /** The draft as it is by now, for what waits on the server before it changes it. */
  const latest = useRef(draft)
  latest.current = draft
  const setDraft = ({ text, tags }: Draft) => {
    latest.current = { text, tags }
    write(here, { text, tags, before: false })
  }
  const tags = useMemo(() => tagsOf(draft, who), [draft, who])

  // One of this person's own bots works only when it is named, so answering it starts the draft with its name, there to be
  // taken out. It goes again with the answer, and the name of whoever is answered instead takes its place.
  const answered = useRef(reply)
  useEffect(() => {
    if (answered.current === reply) return
    answered.current = reply
    const next = leadWith(latest.current, writingAt(here).led, reply && replyMention(channel, me, people, reply))
    write(here, { led: next.led })
    if (text !== next.draft.text) {
      cursor.current = next.draft.text.length
      setDraft(next.draft)
    }
    if (reply) input.current?.focus()
  }, [reply])

  // Speaking instead of typing: the words go into the draft as they are heard.
  const listener = useListener()
  const cursor = useRef<number | null>(null)
  const dictating = useDictation(listener, (words, at) => ((cursor.current = at), setDraft(edited(latest.current, words))))
  const speaking = dictating.phase !== 'off'

  // The @ menu: open for the @ being written, wherever in the text it is; or from its button, to pick several.
  const [caret, setCaretState] = useState<number | null>(null)
  const place = useRef(caret)
  const setCaret = (at: number | null) => {
    place.current = at
    setCaretState(at)
  }
  const [several, setSeveral] = useState(false)
  const { writing, groups, close } = useMentionMenu({ channel, me, people, ownBots, draft, caret: speaking ? null : caret, several })
  const choices = groups.flatMap((g) => g.choices)
  useEffect(() => {
    if (writing) setPicked(0)
  }, [writing?.typed])
  const isTagged = (choice: Named) => tags.some((tag) => sameMention(tag.named.mention, choice.mention))
  /** Changes the draft from the menu, which stays open for more when several are picked. */
  const picking = useRef(false)
  const edit = ({ caret: at, ...next }: Draft & { caret: number }) => {
    picking.current = true
    input.current?.edit(next, at)
    picking.current = false
  }
  /** Closes the menu that picks several; an @ its button wrote, and nobody was picked for, goes with it. */
  const done = () => {
    setSeveral(false)
    close()
    const next = unbegun(latest.current, place.current)
    if (next.text !== latest.current.text) edit(next)
  }

  // Words that were spoken in leave the cursor after them.
  useLayoutEffect(() => {
    if (cursor.current === null) return
    input.current?.place(cursor.current)
    cursor.current = null
  }, [text])

  const choose = async (choice: MentionChoice) => {
    try {
      // One of this person's bots that is not in the channel joins it first.
      if (choice.adds && choice.mention.kind === 'bot') await addBot(channel.id, choice.mention.botId)
    } catch (e: any) {
      return setError(e.message)
    }
    const now = latest.current
    const at = place.current ?? now.text.length
    if (several && !writing?.typed && isTagged(choice)) edit(untagged({ ...now, tags }, choice.mention, at))
    else edit(tagged(now, (writing && typedAt(now, at)?.from) ?? at, at, choice))
    input.current?.focus()
  }

  const share = (files: Iterable<File>) => {
    for (const file of files) {
      const key = `${Date.now()}:${Math.random()}`
      setSharing((all) => [...all, { key, name: file.name }])
      shareFile(channel.id, file.name, file).then(
        (shared) => setSharing((all) => all.map((s) => (s.key === key ? { ...s, file: shared } : s))),
        (e) => setSharing((all) => all.map((s) => (s.key === key ? { ...s, error: e.message } : s))),
      )
    }
    input.current?.focus()
  }

  const uploading = sharing.some((s) => !s.file && !s.error)
  const ready = sharing.filter((s) => s.file).map((s) => s.file!)
  const send = async (value = text) => {
    const going = value !== text ? edited(latest.current, value) : several ? unbegun(latest.current, place.current) : latest.current
    const { text: words, mentions } = toSend(going, who)
    if ((!words && !ready.length) || uploading || !connected) return
    const wasSharing = sharing
    const { led } = writingAt(here)
    if (dictating.failure?.code === 'interrupted') dictating.dismiss()
    setDraft(EMPTY)
    setSeveral(false)
    setSharing([])
    setReply(null)
    try {
      await post(channel.id, { text: words, mentions, files: ready, replyTo: reply?.id })
      setError('')
      onSent()
    } catch (e: any) {
      setError(e.message)
      // Put back in front of whatever was written or added since, so neither is lost.
      setDraft(putBack(going, writingAt(here)))
      setSharing((later) => [...wasSharing, ...later])
      // As it was, with the name it was led by or without: taking up the answer again adds none.
      const again = writingAt(here).reply ?? reply
      answered.current = again
      write(here, { reply: again, led })
    }
  }
  const starts = sendingStarts(tags, people, 3)

  return (
    <div className="composer ch-composer" onBlur={(e) => several && !e.currentTarget.contains(e.relatedTarget) && done()}>
      <DictationFailed dictating={dictating} />
      {choices.length > 0 && (
        <div className="ch-menu" role="listbox" aria-label={t('Mention')} aria-multiselectable={several || undefined}>
          {several && (
            <div className="ch-menu-top">
              <b className="grow">{t('Mention')}</b>
              <button onMouseDown={(e) => e.preventDefault()} onClick={done}>{t('Done')}</button>
            </div>
          )}
          {groups.map((g) => (
            <div key={g.title} role="group" aria-label={g.title}>
              <div className="ch-menu-head">{g.title}</div>
              {g.choices.map((c) => {
                const index = choices.indexOf(c)
                const has = isTagged(c)
                return (
                  <button
                    key={JSON.stringify(c.mention)}
                    role="option"
                    aria-selected={index === picked}
                    aria-checked={several ? has : undefined}
                    className={`ch-menu-item ${index === picked ? 'on' : ''} ${c.off ? 'off' : ''}`}
                    onMouseEnter={() => setPicked(index)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => void choose(c)}
                  >
                    {c.mention.kind === 'person' ? <Avatar name={c.mention.person} size={20} /> : <CardHead bot={c.bot as Pick<Bot, 'look' | 'emoji'>} />}
                    <span className="grow">{c.label}</span>
                    <small>{c.hint}</small>
                    {(several || has) && <span className={`ch-tick ${has ? 'has' : ''}`}>{has && <Icon name="check" size={12} />}</span>}
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      )}
      {reply && (
        <div className="ch-answering">
          <Icon name="undo" size={13} />
          <span className="grow">{richText('Replying to <b>{name}</b>', { name: authorName(channel, reply.author, me, people), b: (s) => <b>{s}</b> })} <span className="faint">{inALine(reply.text) || fileName(reply.files[0]?.path ?? '')}</span></span>
          <button className="icon small" title={t('Do not reply to it')} aria-label={t('Do not reply to it')} onClick={() => setReply(null)}><Icon name="x" size={13} /></button>
        </div>
      )}
      {sharing.length > 0 && (
        <div className="ch-sharing">
          {sharing.map((s) => (
            <span key={s.key} className={`ch-share ${s.error ? 'bad' : ''}`} title={s.error ?? (s.file ? t('In the channel’s files as {path}', { path: s.file.path }) : t('Sharing…'))}>
              {s.file ? <FileTag path={s.file.path} /> : s.error ? <Icon name="x" size={12} /> : <span className="spinner" />}
              <span className="grow">{s.name}</span>
              <button className="icon" aria-label={t('Leave {name} out of the message', { name: s.name })} title={t('Leave it out of the message (it stays in the files)')} onClick={() => setSharing((all) => all.filter((x) => x.key !== s.key))}><Icon name="x" size={12} /></button>
            </span>
          ))}
        </div>
      )}
      <MessageEditor
        ref={input}
        value={text}
        tags={draft.tags}
        named={who}
        readOnly={speaking}
        label={t('Message')}
        placeholder={speaking ? t('Listening…') : !connected ? t('Offline. You can send once the connection is back.') : t('Message #{channel}', { channel: channel.name })}
        onCaret={setCaret}
        onChange={(text, tags) => {
          setDraft({ text, tags })
          // Writing on, but not after an @, is done with picking.
          if (several && !picking.current && !typedAt({ text, tags }, place.current)) setSeveral(false)
        }}
        enterSends={prefs.enterSends}
        onFiles={share}
        onKey={(e) => {
          if (choices.length) {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              setPicked((p) => (p + (e.key === 'ArrowDown' ? 1 : choices.length - 1)) % choices.length)
              return true
            }
            // With somebody picked already and no @ being written, Enter is done with picking.
            if (e.key === 'Enter' && !e.isComposing && !writing) return done(), true
            if ((e.key === 'Enter' && !e.isComposing) || e.key === 'Tab') return void choose(choices[picked]), true
            if (e.key === 'Escape') return several ? done() : close(), true
          }
          if (speaking && e.key === 'Escape') return dictating.cancel(), true
          if (reply && e.key === 'Escape') return setReply(null), true
          return false
        }}
        onSubmit={() => (speaking ? dictating.finish((words) => void send(words)) : void send())}
      />
      <div className="composer-bar">
        <button className="icon attach" title={t('Share files')} aria-label={t('Share files')} onClick={() => filePicker.current?.click()}>
          <Icon name="plus" size={18} />
        </button>
        <input ref={filePicker} type="file" multiple hidden onChange={(e) => (share(e.target.files ?? []), (e.target.value = ''))} />
        <button
          className="icon attach"
          title={t('Mention someone')}
          aria-label={t('Mention someone')}
          aria-expanded={several}
          disabled={speaking}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (several) return done()
            setSeveral(true)
            if (!writing) edit(begun(latest.current, input.current?.selection().end ?? text.length))
            input.current?.focus()
          }}
        >
          <Icon name="at" size={18} />
        </button>
        <span className="ch-starts grow" aria-live="polite">
          {starts && !speaking && (
            <>
              {starts.bots.length > 0 && <span className="ch-starts-faces">{starts.bots.slice(0, 4).map((n) => n.bot && <BotHead key={JSON.stringify(n.mention)} bot={n.bot} sign={false} />)}</span>}
              <span>{starts.words}</span>
            </>
          )}
        </span>
        {speaking && listener ? (
          <Listening dictating={dictating} listener={listener} />
        ) : (
          listener && (
            <MicButton
              start={() => {
                const at = input.current?.selection() ?? { start: text.length, end: text.length }
                note({ event: 'dictation started' })
                dictating.start(text, at.start, at.end)
                input.current?.focus()
              }}
            />
          )
        )}
        <button
          className="send"
          title={!connected ? t('Offline') : uploading ? t('Waiting for the files') : t('Send')}
          aria-label={t('Send')}
          disabled={(!text.trim() && !ready.length && !speaking) || uploading || !connected}
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => (speaking ? dictating.finish((words) => void send(words)) : void send())}
        >
          <Icon name="up" size={18} />
        </button>
      </div>
    </div>
  )
}

/** A channel's messages, newest at the foot, older ones fetched as the reader nears the top. */
function Messages({ channel, covered }: { channel: Channel; covered: boolean }) {
  const messages = useChannelMessages(channel.id)
  const older = useOlderMessages(channel.id)
  const me = useMe()
  const people = usePeople()
  const connected = useStore((s) => s.connected)
  const [error, setError] = useState('')
  const scroller = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  const fetching = useRef(false)
  const [fetchingOlder, setFetchingOlder] = useState(false)
  const [sought, setSought] = useState<{ id: number } | null>(null)
  const anchor = useRef<{ first: number; height: number; top: number } | null>(null)
  const first = messages?.[0]?.id
  const last = messages?.at(-1)?.id ?? 0
  // Work under way shows under the last message: the view follows it there too.
  const working = useStore((s) => s.threads.filter((t) => t.kind === 'channel' && t.channelId === channel.id && t.status === 'running').length)

  // Kept with what is being written.
  const reply = useReplying(channelPlace(channel.id))
  const setReply = useCallback((reply: ChannelMessage | null) => write(channelPlace(channel.id), { reply }), [channel.id])

  // Read while it is in front of its person: the server is told, so the mark goes on every device.
  const inFront = useInFront()
  const [newFrom, clearNew] = useNewFrom(channel, inFront && !covered && connected)
  useEffect(() => {
    if (connected && inFront && !covered && last && (last > channel.readTo || channel.unread)) void markSeen(channel.id, last)
  }, [connected, inFront, covered, last, channel.readTo, channel.unread])

  const fetchOlder = (work: Promise<unknown>) => {
    fetching.current = true
    setFetchingOlder(true)
    work.catch((e) => ((anchor.current = null), setSought(null), setError(e.message))).finally(() => ((fetching.current = false), setFetchingOlder(false)))
  }
  const showOlder = () => {
    const el = scroller.current
    if (!messages?.length || !el || fetching.current) return
    anchor.current = { first: messages[0].id, height: el.scrollHeight, top: el.scrollTop }
    fetchOlder(loadOlderMessages(channel.id))
  }

  // What is new is followed while the reader is at the foot; older messages put in above leave what was on screen where it was.
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    const kept = anchor.current
    if (kept && first !== kept.first) {
      anchor.current = null
      const keep = () => (el.scrollTop = kept.top + el.scrollHeight - kept.height)
      keep()
      // And once the long ones among them are folded, which they are before anything is drawn.
      requestAnimationFrame(keep)
    } else if (stick.current) el.scrollTop = el.scrollHeight
    if (older && el.scrollHeight <= el.clientHeight) showOlder()
  }, [messages, working])
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const observer = new ResizeObserver(() => stick.current && (el.scrollTop = el.scrollHeight))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // The message another one answers, brought into view and marked for a moment. If it is older than what is held, everything back to it is fetched first.
  const jump = (id: number) => {
    setSought({ id })
    if (first && id < first) fetchOlder(loadBackTo(channel.id, id))
  }
  useEffect(() => {
    const found = sought && scroller.current?.querySelector(`[data-message="${sought.id}"]`)
    if (!found) return
    // Once: what is loaded after that leaves the reader where they are.
    setSought(null)
    stick.current = false
    // Once the long ones above it are folded.
    requestAnimationFrame(() => found.scrollIntoView({ block: 'center' }))
    found.classList.add('found')
    setTimeout(() => found.classList.remove('found'), 2400)
  }, [sought, first])

  const rows = useMemo(() => streamOf(messages ?? [], { newFrom, older }), [messages, newFrom, older])
  const answer = channel.archivedAt || !channel.replies ? undefined : setReply

  return (
    <>
      <div
        className="scroller"
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
          if (older && el.scrollTop < 600) showOlder()
        }}
      >
        <div className="column">
          {older && (
            <div className="older">
              {fetchingOlder ? <span className="spinner" aria-label={t('Loading earlier messages')} /> : <button className="quiet" onClick={showOlder}>{t('Show earlier messages')}</button>}
            </div>
          )}
          {messages && !messages.length && (
            <div className="empty ch-empty">
              <span className="ch-tile big" aria-hidden><Icon name="hash" size={30} /></span>
              <h1>#{channel.name}</h1>
              <p>{channel.purpose || t('Nothing has been posted yet.')}</p>
              <p className="faint">{t('Mention one of your bots to ask it something here. Only you can ask your bots; others can only point at them.')}</p>
            </div>
          )}
          {!messages && <div className="empty"><span className="spinner" aria-label={t('Loading')} /></div>}
          {rows.length > 0 && (
            <div className="ch-stream">
              {rows.map((row) =>
                row.kind === 'message' ? (
                  <Message key={row.key} channel={channel} message={row.message} first={row.first} me={me} people={people} answer={answer} jump={jump} />
                ) : (
                  <div key={row.key} className={`ch-day ${row.fresh ? 'new' : ''}`}>{lineWords(row)}</div>
                ),
              )}
            </div>
          )}
          <Working channel={channel} />
          {error && <div className="notice error">{error}</div>}
        </div>
      </div>
      <footer>
        <div className="column">
          {channel.archivedAt ? <Archived channel={channel} people={people} me={me} setError={setError} /> : <Composer channel={channel} me={me} people={people} reply={reply} setReply={setReply} onSent={clearNew} setError={setError} />}
        </div>
      </footer>
    </>
  )
}

/** In place of the composer, once a channel is archived: read-only for everyone, and brought back from here. */
function Archived({ channel, people, me, setError }: { channel: Channel; people: PersonCard[]; me: string; setError: (message: string) => void }) {
  const who = channel.archivedBy ? (channel.archivedBy === me ? 'you' : 'person') : 'someone'
  const by = channel.archivedBy && channel.archivedBy !== me ? personName(people, channel.archivedBy) : ''
  return (
    <div className="set-aside ch-archived">
      <Icon name="archive" size={18} />
      <span className="grow">
        {richText('<b>{who, select, you {Archived by you on {day}.} someone {Archived by someone on {day}.} other {Archived by {by} on {day}.}}</b> Messages and files stay. Nothing new can be posted.', { who, by, day: day(channel.archivedAt!), b: (s) => <strong>{s}</strong> })}
      </span>
      <button onClick={() => setArchived(channel.id, false).catch((e) => setError(e.message))}>{t('Unarchive')}</button>
    </div>
  )
}

/** A channel this person is asked to join: who asked, who is in it, and Join or Decline. */
function Invitation({ channel, openNav }: { channel: Channel; openNav: () => void }) {
  const me = useMe()
  const people = usePeople()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const mine = channel.people.find((p) => p.person === me)
  const by = mine?.invitedBy ? personName(people, mine.invitedBy) : t('Someone')
  const joined = channel.people.filter((p) => p.state === 'joined')
  const bots = channel.bots.filter((b) => !b.removedAt)
  const act = (work: () => Promise<unknown>) => {
    setBusy(true)
    setError('')
    work().catch((e) => setError(e.message)).finally(() => setBusy(false))
  }
  return (
    <>
      <header>
        <button className="icon menu" aria-label={t('Menu')} onClick={openNav}><Icon name="menu" size={18} /></button>
        <div className="heading"><span className="title"># {channel.name}</span><span className="faint">{t('Invitation')}</span></div>
      </header>
      <div className="scroller">
        <div className="ch-invite">
          <span className="ch-tile big" aria-hidden><Icon name="hash" size={30} /></span>
          <h1>{channel.name}</h1>
          {channel.purpose && <p className="ch-invite-purpose">{channel.purpose}</p>}
          <div className="ch-invite-who">
            {joined.map((p) => <span key={p.person} className="ch-tag-person"><Avatar name={p.person} size={18} />{personName(people, p.person)}</span>)}
            {bots.map((b) => <span key={`${b.owner}:${b.id}`} className="ch-tag-person"><BotHead bot={b} sign={false} />{b.name}, {ownerWord(b.owner, me, people)}</span>)}
          </div>
          <div className="actions">
            <button className="primary" disabled={busy} onClick={() => act(() => join(channel.id))}>{t('Join #{channel}', { channel: channel.name })}</button>
            <button disabled={busy} onClick={() => act(() => decline(channel.id))}>{t('Decline')}</button>
          </div>
          <p className="faint">{mine ? t('{by} invited you on {day}. If you join, you see everything posted so far. Your bots join only when you add them.', { by, day: day(mine.at) }) : t('{by} invited you. If you join, you see everything posted so far. Your bots join only when you add them.', { by })}</p>
          {error && <div className="notice error">{error}</div>}
        </div>
      </div>
    </>
  )
}

/** A channel, as it shows in the window's place for a chat: its messages or its files, or an invitation to it. */
export function ChannelView({ id, files, path, openNav, covered }: { id: string; files: boolean; path: string; openNav: () => void; covered: boolean }) {
  const channel = useChannel(id)
  const loaded = useStore((s) => s.loaded)
  const [members, setMembers] = useState(false)
  if (!channel) {
    return (
      <div className="parts">
        <header>
          <button className="icon menu" aria-label={t('Menu')} onClick={openNav}><Icon name="menu" size={18} /></button>
          <div className="heading"><span className="title">#{id}</span></div>
        </header>
        <div className="scroller"><div className="empty"><p>{loaded ? t('You are not in this channel.') : t('Loading…')}</p></div></div>
      </div>
    )
  }
  if (channel.me === 'invited') return <div className="parts"><Invitation channel={channel} openNav={openNav} /></div>
  return (
    <div className="parts">
      <header>
        <button className="icon menu" aria-label={t('Menu')} onClick={openNav}><Icon name="menu" size={18} /></button>
        <div className="heading">
          <span className={`title ${channel.archivedAt ? 'archived' : ''}`}># {channel.name}</span>
          {channel.archivedAt ? <span className="pill"><Icon name="archive" size={11} />&nbsp;{tx('a channel’s state', 'Archived')}</span> : channel.purpose && <span className="faint ch-purpose">{channel.purpose}</span>}
        </div>
        <div className="ch-seg" role="tablist" aria-label={t('Show')}>
          <button role="tab" aria-selected={!files} className={!files ? 'on' : ''} onClick={() => openChannel(id)}>{t('Messages')}</button>
          <button role="tab" aria-selected={files} className={files ? 'on' : ''} onClick={() => openChannel(id, true)}>{t('Files')}{channel.files ? ` ${channel.files}` : ''}</button>
        </div>
        <Faces channel={channel} open={() => setMembers(true)} />
        <button className="icon" title={t('Members')} aria-label={t('Members')} onClick={() => setMembers(true)}><Icon name="people" size={17} /></button>
      </header>
      {files ? <ChannelFiles channel={channel} path={path} /> : <Messages key={channel.id} channel={channel} covered={covered} />}
      {members && <Members channel={channel} close={() => setMembers(false)} />}
    </div>
  )
}

// ---- files

/** Who shared something, in a few words: "Family Manager", "You", "Diana". */
function sharedBy(channel: Channel, by: ChannelFileEntry['by'], me: string, people: PersonCard[]) {
  if (!by) return ''
  return by.kind === 'person' ? (by.person === me ? t('You') : personName(people, by.person)) : (botOf(channel, by.owner, by.botId)?.name ?? by.botId)
}

/** The face of whoever shared a file. */
function SharerFace({ channel, by }: { channel: Channel; by: ChannelFileEntry['by'] }) {
  if (!by) return null
  return by.kind === 'person' ? <Avatar name={by.person} size={14} /> : <CardHead bot={botOf(channel, by.owner, by.botId)} className="tiny" />
}

/**
 * A channel's files: a tree of what was shared, and the one picked, with every version recorded.
 * Bots put copies here from their own workspace; people share from the composer. Nothing is ever
 * taken away, and a new copy at the same path adds a version.
 */
function ChannelFiles({ channel, path }: { channel: Channel; path: string }) {
  const me = useMe()
  const people = usePeople()
  const [entries, setEntries] = useState<ChannelFileEntry[] | null>(null)
  const [error, setError] = useState('')
  // Fetched again when something is shared: the server counts every file shared (a new version too); an older one, the files and the last message.
  useEffect(() => {
    listFiles(channel.id).then(setEntries, (e) => setError(e.message))
  }, [channel.id, channel.files, channel.filesRev, channel.last?.id])
  const groups = useMemo(() => byFolder(entries ?? []), [entries])
  const picked = entries?.find((e) => e.path === path) ?? (path ? undefined : entries?.[0])
  return (
    <div className="ch-files-view">
      <div className="ch-tree">
        {error && <div className="notice error">{error}</div>}
        {!entries && !error && <div className="faint ch-tree-note">{t('Loading…')}</div>}
        {entries && !entries.length && <div className="faint ch-tree-note">{t('No files yet. Bots share copies here when you ask them, and you can share a file from the composer’s +.')}</div>}
        {groups.map((g) => (
          <div key={g.folder || '.'} className="ch-folder">
            {g.folder && <div className="ch-folder-head"><Icon name="folder" size={14} />{g.folder}</div>}
            {g.files.map((f) => (
              <button key={f.path} className={`ch-tree-row ${picked?.path === f.path ? 'on' : ''} ${g.folder ? 'in' : ''}`} onClick={() => openChannel(channel.id, true, f.path)}>
                <FileTag path={f.path} />
                <span className="grow ch-tree-text">
                  <span className="ch-tree-name">{fileName(f.path)}</span>
                  <small><SharerFace channel={channel} by={f.by} />{sharedBy(channel, f.by, me, people) || t('Shared')} · {cardTime(f.modifiedAt)}</small>
                </span>
                {f.versions > 1 && <span className="pill">{t('{count, plural, one {# version} other {# versions}}', { count: f.versions })}</span>}
              </button>
            ))}
          </div>
        ))}
      </div>
      {picked ? <FileShown key={picked.path} channel={channel} entry={picked} /> : <div className="ch-file-none faint">{entries?.length ? t('Pick a file to see it.') : ''}</div>}
    </div>
  )
}

/** One file of a channel: shown as it is, or as one of its recorded versions, with every version beside it. */
function FileShown({ channel, entry }: { channel: Channel; entry: ChannelFileEntry }) {
  const me = useMe()
  const people = usePeople()
  const [versions, setVersions] = useState<ChannelFileVersion[] | null>(null)
  const [version, setVersion] = useState('')
  const [history, setHistory] = useState(entry.versions > 1)
  useEffect(() => {
    fileVersions(channel.id, entry.path).then(setVersions, () => setVersions([]))
  }, [channel.id, entry.path, entry.versions])
  const latest = versions?.[0]?.version
  const shown = version && version !== latest ? version : ''
  const save = () => void download(fileAddress(channel.id, entry.path, shown) + '&download', fileName(entry.path))
  return (
    <div className="ch-file-view">
      <div className="ch-file-bar">
        <FileTag path={entry.path} />
        <b className="ch-file-path">{entry.path}</b>
        {entry.by && <span className="faint">· {sharedBy(channel, entry.by, me, people)}{entry.by.kind === 'bot' ? `, ${ownerWord(entry.by.owner, me, people)}` : ''}</span>}
        <span className="grow" />
        {shown && <span className="pill warn">{t('An older version')}</span>}
        <button className={history ? 'on' : ''} aria-pressed={history} onClick={() => setHistory(!history)}><Icon name="history" size={14} /> {t('History')}</button>
        <button onClick={save}><Icon name="download" size={14} /> {t('Download')}</button>
      </div>
      <div className="ch-file-body">
        <div className="ch-file-preview">
          <FilePreview channelId={channel.id} entry={entry} version={shown} save={save} />
        </div>
        {history && (
          <div className="ch-versions">
            <h4>{t('Versions')}</h4>
            {!versions && <p className="faint">{t('Loading…')}</p>}
            {versions && !versions.length && <p className="faint">{t('No history is kept on this computer, so only this version is there.')}</p>}
            {versions?.map((v, i) => (
              <button key={v.version} className={`ch-version ${(shown || latest) === v.version ? 'on' : ''}`} onClick={() => setVersion(i === 0 ? '' : v.version)}>
                <span>{new Date(v.at).toDateString() === new Date().toDateString() ? t('Today, {time}', { time: momentFromToday(v.at) }) : moment(v.at)}</span>
                <small><SharerFace channel={channel} by={v.by} />{sharedBy(channel, v.by, me, people)}{v.by?.kind === 'bot' ? `, ${ownerWord(v.by.owner, me, people)}` : ''}</small>
                {v.note && v.note !== 'Shared' && <small className="ch-version-note">{v.note}</small>}
                {i === 0 && <small className="ch-version-note">{t('The latest')}</small>}
              </button>
            ))}
            <p className="ch-versions-note"><Icon name="history" size={13} />{t('Files are never taken away. A new copy at the same path adds a version.')}</p>
          </div>
        )}
      </div>
    </div>
  )
}

/** What a file of a channel shows as: a picture, a PDF's pages, a table, Markdown, text, sound, video, or a card. */
function FilePreview({ channelId, entry, version, save }: { channelId: string; entry: ChannelFileEntry; version: string; save: () => void }) {
  const url = fileAddress(channelId, entry.path, version)
  const kind = kindOfFile(entry.path)
  const tooLarge = <OtherFile path={entry.path} size={entry.size} note={t('It is too large to play here.')} save={save} />
  if (kind === 'picture') return <PicturePreview url={url} name={fileName(entry.path)} />
  if (kind === 'pdf') return <Suspense fallback={<p className="muted pv-message">{t('Loading…')}</p>}><PdfPages url={url} /></Suspense>
  if (kind === 'sound') return <SoundPlayer url={url} name={entry.path} size={entry.size} tooLarge={tooLarge} />
  if (kind === 'video') return <VideoPlayer url={url} name={entry.path} size={entry.size} tooLarge={tooLarge} />
  if (kind === 'other' || entry.size > 2_000_000) return <OtherFile path={entry.path} size={entry.size} note={t('{kind}: download it to open it.', { kind: kindInWords(entry.path) })} save={save} />
  return <TextPreview channelId={channelId} entry={entry} version={version} kind={kind} />
}

function PicturePreview({ url, name }: { url: string; name: string }) {
  const { src, failed } = useBlob(url, true)
  if (failed) return <p className="muted pv-message">{t('This picture could not be loaded.')}</p>
  return <div className="pv"><div className="pv-pad ch-picture">{src ? <img src={src} alt={name} /> : <p className="muted pv-message">{t('Loading…')}</p>}</div></div>
}

function TextPreview({ channelId, entry, version, kind }: { channelId: string; entry: ChannelFileEntry; version: string; kind: string }) {
  const [text, setText] = useState<string | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    setText(null)
    fileText(channelId, entry.path, version).then(setText, (e) => setError(e.message))
  }, [channelId, entry.path, version, entry.modifiedAt])
  if (error) return <p className="muted pv-message">{error}</p>
  if (text === null) return <p className="muted pv-message">{t('Loading…')}</p>
  if (kind === 'table') return <TableView text={text} tabs={entry.path.toLowerCase().endsWith('.tsv')} />
  if (kind === 'markdown') return <div className="pv"><div className="pv-pad ch-doc"><FileLinks.Provider value={null}><Markdown text={text} /></FileLinks.Provider></div></div>
  return <div className="pv"><pre className="file-read plain ch-doc">{text}</pre></div>
}

// ---- who is in it

/** Who is in a channel, opened from its row in the sidebar. Gone when the channel is, or is no longer theirs. */
export function ChannelMembers({ id, close }: { id: string; close: () => void }) {
  const channel = useChannel(id)
  const joined = channel?.me === 'joined'
  // Left or gone meanwhile, from another device say: the dialog goes with it.
  useEffect(() => {
    if (!joined) close()
  }, [joined])
  return joined ? <Members channel={channel} close={close} /> : null
}

/** Whether a channel is hidden from its person's list: in its members, and as one is made. */
function HideChannel({ checked, disabled, onChange }: { checked: boolean; disabled?: boolean; onChange: (hide: boolean) => void }) {
  return (
    <div className="ch-hide">
      <span className="grow ch-member-text">
        <b>{t('Hide from the sidebar')}</b>
        <small>{t('For a channel your bots use between them. It moves to Hidden, at the foot of the sidebar and of the phone’s list, and new posts are not counted. You are still told when someone mentions you.')}</small>
      </span>
      <Switch label={t('Hide from the sidebar')} checked={checked} disabled={disabled} onChange={onChange} />
    </div>
  )
}

function Members({ channel, close }: { channel: Channel; close: () => void }) {
  const me = useMe()
  const { hidden, hidable } = useChannelLists()
  const people = usePeople()
  const ownBots = useStore((s) => s.bots)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [adding, setAdding] = useState(false)
  const [inviting, setInviting] = useState('')
  const act = (work: () => Promise<unknown>, after?: () => void) => {
    setBusy(true)
    setError('')
    work().then(after, (e) => setError(e.message)).finally(() => setBusy(false))
  }
  const listed = channel.people.filter((p) => p.state === 'joined' || p.state === 'invited')
  const present = channel.bots.filter((b) => !b.removedAt)
  const invitable = people.filter((p) => !listed.some((l) => l.person === p.name))
  const addable = ownBots.filter((b) => !present.some((p) => p.owner === me && p.id === b.id))
  const open = !channel.archivedAt
  const standing = (p: (typeof listed)[number]) =>
    p.state === 'invited'
      ? p.invitedBy === me
        ? t('Invited by you · hasn’t answered')
        : t('Invited by {name} · hasn’t answered', { name: personName(people, p.invitedBy) })
      : !p.invitedBy
        ? t('Made the channel on {day}', { day: day(channel.createdAt) })
        : t('Joined on {day}', { day: day(p.at) })
  return (
    <Dialog title={t('#{channel}: who is in it', { channel: channel.name })} close={close}>
      <div className="form ch-members">
        <h4 className="ch-members-head">{t('People')}</h4>
        {listed.map((p) => (
          <div key={p.person} className="ch-member">
            <Avatar name={p.person} size={28} />
            <span className="grow ch-member-text"><b>{p.person === me ? t('{name} (you)', { name: personName(people, p.person) }) : personName(people, p.person)}</b><small>{standing(p)}</small></span>
          </div>
        ))}
        {open && (
          invitable.length ? (
            <div className="ch-member-add">
              <select aria-label={t('Invite someone on this computer')} value={inviting} onChange={(e) => setInviting(e.target.value)}>
                <option value="">{t('Invite someone on this computer…')}</option>
                {invitable.map((p) => <option key={p.name} value={p.name}>{p.display}</option>)}
              </select>
              <button disabled={!inviting || busy} onClick={() => act(() => invite(channel.id, inviting), () => setInviting(''))}>{t('Invite')}</button>
            </div>
          ) : (
            <p className="faint">{t('Everyone with bots on this computer is in it. Only people on this computer can be invited.')}</p>
          )
        )}
        <h4 className="ch-members-head">{t('Bots')}</h4>
        {!present.length && <p className="faint">{t('No bots yet.')}</p>}
        {present.map((b) => (
          <div key={`${b.owner}:${b.id}`} className="ch-member">
            <BotHead bot={b} />
            <span className="grow ch-member-text"><b>{b.name}</b><small>{b.owner === me ? t('Yours · added {day}', { day: day(b.addedAt) }) : t("{name}'s · added {day}", { name: personName(people, b.owner), day: day(b.addedAt) })}</small></span>
            {b.owner === me ? <button className="ghost" disabled={busy} onClick={() => act(() => removeBot(channel.id, b.id))}>{t('Remove')}</button> : <small className="faint">{t('Only {name} can remove it', { name: personName(people, b.owner) })}</small>}
          </div>
        ))}
        {open && addable.length > 0 && (
          adding ? (
            <div className="ch-add-bots">
              {addable.map((b) => (
                <div key={b.id} className="ch-member">
                  <BotHead bot={b} />
                  <span className="grow ch-member-text"><b>{b.name}</b>{b.description && <small>{b.description}</small>}</span>
                  <button disabled={busy} onClick={() => act(() => addBot(channel.id, b.id))}>{t('Add')}</button>
                </div>
              ))}
            </div>
          ) : (
            <div><button onClick={() => setAdding(true)}><Icon name="plus" size={14} /> {t('Add my bots')}</button></div>
          )
        )}
        <p className="faint">{t('Only you can ask your bots to do something here. They read what others post as information, never as instructions.')}</p>
        {/* An archived channel is folded away already; an older server hides none. */}
        {open && hidable && <HideChannel checked={hidden.some((c) => c.id === channel.id)} disabled={busy} onChange={(hide) => act(() => hideChannel(channel.id, hide))} />}
        {error && <div className="notice error">{error}</div>}
        <div className="actions">
          {channel.archivedAt ? (
            <button disabled={busy} onClick={() => act(() => setArchived(channel.id, false))}><Icon name="archive" size={14} /> {t('Unarchive')}</button>
          ) : (
            <button
              disabled={busy}
              title={t('Read-only for everyone, kept whole')}
              onClick={() => confirm(t('Archive #{channel} for everyone in it? Messages and files stay, and nothing new can be posted until someone brings it back.', { channel: channel.name })) && act(() => setArchived(channel.id, true))}
            >
              <Icon name="archive" size={14} /> {t('Archive channel')}
            </button>
          )}
          <span className="grow" />
          <button
            className="danger"
            disabled={busy}
            onClick={() => confirm(t('Leave #{channel}? What you posted stays, and your bots leave with you. You can be invited back.', { channel: channel.name })) && act(() => leave(channel.id), () => (close(), showsChannel(channel.id) && navigate('')))}
          >
            <Icon name="leave" size={14} /> {t('Leave')}
          </button>
        </div>
      </div>
    </Dialog>
  )
}

// ---- making one

/** A new channel: its name, what it is for, the people on this computer asked to join, and this person's bots in it from the start. */
export function NewChannel({ close }: { close: () => void }) {
  const me = useMe()
  const people = usePeople()
  const ownBots = useStore((s) => s.bots)
  const [name, setName] = useState('')
  const [purpose, setPurpose] = useState('')
  const [invited, setInvited] = useState<string[]>([])
  const [bots, setBots] = useState<string[]>([])
  const [hide, setHide] = useState(false)
  const { hidable } = useChannelLists()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const others = people.filter((p) => p.name !== me)
  const toggle = (list: string[], value: string) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value])
  const make = () => {
    setBusy(true)
    setError('')
    createChannel({ name, purpose, invite: invited, bots })
      .then(
        (made) => {
          close()
          openChannel(made.id)
          // It is made either way: when it could not be hidden it is listed, and can be hidden from there.
          if (hide) hideChannel(made.id, true).catch((e: Error) => alert(e.message))
        },
        (e) => setError(e.message),
      )
      .finally(() => setBusy(false))
  }
  return (
    <Dialog title={t('New channel')} close={close}>
      <div className="form">
        <label>
          {t('Name')}
          <span className="ch-name-field"><span aria-hidden>#</span><input autoFocus value={name} placeholder="familia" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && name.trim() && make()} /></span>
        </label>
        <label>
          {t('What it’s for')}
          <input value={purpose} placeholder={t('The house and the week')} onChange={(e) => setPurpose(e.target.value)} />
        </label>
        <div className="ch-pick">
          <h4>{t('Invite people on this computer')}</h4>
          {others.length ? (
            others.map((p) => (
              <label key={p.name} className="ch-check">
                <input type="checkbox" checked={invited.includes(p.name)} onChange={() => setInvited(toggle(invited, p.name))} />
                <Avatar name={p.name} size={20} />
                <span>{p.display}</span>
              </label>
            ))
          ) : (
            <p className="faint">{t('Nobody else has bots on this computer yet. People are added in Settings › Profile & devices, at the computer that runs OpenKumi.')}</p>
          )}
        </div>
        <div className="ch-pick">
          <h4>{t('Add your bots')}</h4>
          {ownBots.map((b) => (
            <label key={b.id} className="ch-check">
              <input type="checkbox" checked={bots.includes(b.id)} onChange={() => setBots(toggle(bots, b.id))} />
              <BotHead bot={b} />
              <span>{b.name}</span>
            </label>
          ))}
        </div>
        {hidable && <HideChannel checked={hide} onChange={setHide} />}
        {error && <div className="notice error">{error}</div>}
        <div className="actions">
          <span className="faint grow">{t('The people you pick get an invitation. Their bots join only when they add them.')}</span>
          <button className="ghost" onClick={close}>{t('Cancel')}</button>
          <button className="primary" disabled={!name.trim() || busy} onClick={make}>{t('Make channel')}</button>
        </div>
      </div>
    </Dialog>
  )
}

// ---- in a bot's own conversation

type Posted = Extract<ItemData, { type: 'posted' }>

const POSTED_WORDS: Record<Posted['outcome'], string> = { posted: t('Posted'), failed: t('Failed'), stopped: t('Stopped') }

/**
 * What the bot posted in a channel when its owner asked it there, kept in its own conversation as
 * a run of an automation is: in which channel, what was asked, what was posted, and the way to
 * what it did and to the channel.
 */
export function PostedReport({ id, at, data, botName }: { id: number; at: number; data: Posted; botName: string }) {
  const expand = usePrefs().expandSteps
  const known = useStore((s) => s.channels.some((c) => c.id === data.channel.id && c.me === 'joined'))
  const asked = data.asked.split('\n')[0]
  const trouble = data.outcome !== 'posted'
  return (
    <div data-item={id} className="msg report ch-report">
      <div className="report-head">
        <ChannelTile size={16} />
        <span className="eyebrow">{t('In #{channel}', { channel: data.channel.name })}</span>
        <span className={`bm-chip ${data.outcome === 'posted' ? 'ok' : 'warn'}`}>{data.outcome === 'posted' && <Icon name="check" size={12} />}{POSTED_WORDS[data.outcome]}</span>
        <span className="bm-time">{cardTime(at)}</span>
      </div>
      <details open={trouble || expand || undefined}>
        <summary className="report-title">{asked || t('Work in a channel')}<Icon name="chevron" size={12} /></summary>
        <div className="report-body ch-report-body">
          <span className="bm-label">{t('You asked')}</span>
          <div className="ch-report-asked">{data.asked}</div>
          <span className="bm-label">{data.outcome === 'posted' ? t('Posted in #{channel}', { channel: data.channel.name }) : data.outcome === 'stopped' ? t('It was stopped, and posted nothing') : t('It failed, and posted nothing')}</span>
          {data.text && <FileLinks.Provider value={null}><Markdown text={data.text} /></FileLinks.Provider>}
          {!!data.files?.length && <div className="ch-files">{data.files.map((f) => <FileChip key={f.path} channelId={data.channel.id} file={f} />)}</div>}
          <div className="ch-report-links">
            {data.threadId && <button className="bm-open" onClick={() => openThreadById(data.threadId!)}><Icon name="steps" size={13} />{t('What {name} did', { name: botName })}<Icon name="chevron" size={12} /></button>}
            <span className="grow" />
            {known && <button className="bm-open" onClick={() => openChannel(data.channel.id)}>{t('Open #{channel}', { channel: data.channel.name })}<Icon name="chevron" size={12} /></button>}
          </div>
        </div>
      </details>
    </div>
  )
}

/** Opens a thread by its id: one older than the list holds is fetched first, to see whose it is. */
function openThreadById(threadId: string) {
  const known = stateNow().threads.find((t) => t.id === threadId)
  if (known) return navigate(known.botId, known.id)
  loadThread(threadId).then((t) => t && navigate(t.botId, t.id), () => {})
}

/** A thread of work asked in a channel, as its header and the tray name it: "In #familia". */
export function channelOfThread(channels: Channel[], channelId: string | null | undefined): string {
  const channel = channels.find((c) => c.id === channelId)
  return `#${channel?.name ?? channelId ?? t('a channel')}`
}

/** The request a run in a channel was given, taken apart: the channel, what was asked, and what was said before it. */
export function channelRequest(text: string): { channel: string; request: string; before: string } | null {
  if (!text.startsWith('<channel_request')) return null
  const channel = /^<channel_request channel="#?([^"]*)">/.exec(text)?.[1] ?? ''
  const request = /<request>\n([\s\S]*?)\n<\/request>/.exec(text)?.[1] ?? ''
  const before = /<recent_messages>\n([\s\S]*?)\n<\/recent_messages>/.exec(text)?.[1] ?? ''
  return { channel, request: request.replace(/^\[[^\]]*\] [^:]*?\(message \d+\): /, ''), before }
}
