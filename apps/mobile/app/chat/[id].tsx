// A bot's conversation (or the thread of one of its subagents): what was said, what the bot did,
// its reply as it is written, and a place to answer.
import { type ComponentRef, Fragment, createContext, memo, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Alert, Keyboard, KeyboardAvoidingView, Linking, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, TextInput, type TextInputInstance, View } from 'react-native'
import { LegendList, type LegendListRef } from '@legendapp/list/react-native'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useHeaderHeight } from 'expo-router/react-navigation'
import { TextInputWrapper } from 'expo-paste-input'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Attachment, Bot, BotRef, CallLine, Follow, Item, Origin, OwnWords, ProactiveMark, Question, Said, Thread, Upload } from '@openkumi/shared'
import { followNoteWords } from '@openkumi/client/follows'
import { useArtifactCard, useArtifactLabel } from '@openkumi/client/artifacts'
import { useBotId } from '@openkumi/client/bots'
import { channelRequest } from '@openkumi/client/channels'
import { note } from '@openkumi/client/telemetry'
import { type Picked, MAX, addFiles, inGallery, removeFile, sent, usePending } from '@openkumi/client/attachments'
import { useWriting, write, writingAt } from '@openkumi/client/drafts'
import { botPlace, changePlace } from '@openkumi/client/unsent'
import { beginChange, endChange, goingWith, keepToSend, saveChange, seenOf, useOutbox } from '@openkumi/client/outbox'
import { lateLine } from '@openkumi/client/late'
import { clearFlag, markRead, unread } from '@openkumi/client/attention'
import { type AskedState, type Reply, openQuestions, questionsIn, useAsking } from '@openkumi/client/questions'
import { goneWords, useModelStanding } from '@openkumi/client/models'
import { canReact, reactionsOf, reactionsOn } from '@openkumi/client/reactions'
import { PROACTIVE_UPDATE, goesBackTo, stopFollowing, writtenAt } from '@openkumi/client/proactive'
import { openApprovals, usePowerIcon } from '@openkumi/client/approvals'
import { shownAsUpload } from '@openkumi/client/youtube'
import { moment, momentFromToday, runBrief } from '@openkumi/client/automations'
import { type Ask, type CardState, type RunSent, ASK_CARD, CARD_WORDS, askState, asksIn, cardTime, cardWhat, hasWork, mayBeAnswering, originWords, receivedState, runSentWords, sentByRuns, sentState } from '@openkumi/client/asks'
import { bothEnds, canTakeBack, fromWhom, letGo, sendNow, takeBack, useAnswering, useWaiting, waitingText, workOf } from '@openkumi/client/queue'
import { callLength, useCalling } from '@openkumi/client/calls'
import { type Report, type ReportTile, clockFace, parseReport, reportLine, reportPreview, reportState, reportTile, reportTrouble } from '@openkumi/client/reports'
import { type SecretAsk, answerSecret, declineSecret, isSecretAsk, secretAsk } from '@openkumi/client/secrets'
import { type PowerOffer, declineOffer, isPowerOffer, offeredBot, offeredPower, powerOffer, useAcceptedOffer } from '@openkumi/client/offers'
import { describe } from '@openkumi/client/steps'
import { useSync } from '@openkumi/client/sync'
import { type Cause, type Piece, type TurnLine, holds, inTurns, lineMark, lineParts, liveParts } from '@openkumi/client/turns'
import { api, loadOlder, loadThread, mainThread, openThread, useStore, useSuperpowers } from '@openkumi/client/store'
import { type Spawned, outcomesIn, spawnedBy, trayOf, waitingFor } from '@openkumi/client/subagents'
import { NotGoing, SentFiles, Tray, chooseFiles, pasteFiles } from '../../src/Attachments'
import { useChatCamera } from '../../src/ChatCamera'
import { Gallery } from '../../src/Gallery'
import { Glyph, PathGlyph, SuperpowerIcon } from '../../src/icons'
import { FileLinks, Markdown, copy } from '../../src/Markdown'
import { SelectableText } from '../../src/SelectableText'
import { BrowserPip } from '../../src/BrowserPip'
import { useCallBarRoom } from '../../src/CallBar'
import { canCall, startCall } from '../../src/calls'
import { ListeningRow, MicButton, SpokenWords, listener, useSpeaking } from '../../src/Dictation'
import { doneAsking, useAsked } from '../../src/widgets'
import { ModelChip } from '../../src/ModelChip'
import { NoModel } from '../../src/NoModel'
import { ChangingHead, KeptMessages } from '../../src/NotSent'
import { PageSheet, PageView, Sheet } from '../../src/PageView'
import { AskedRecord, Questions, WritingAnswer } from '../../src/Questions'
import { BotReaction, ReplyFoot, Reacting } from '../../src/Reactions'
import { Answered, Approvals } from '../../src/Approvals'
import { UploadCard } from '../../src/Videos'
import { FollowCard } from '../../src/Follows'
import { useTextScale } from '../../src/prefs'
import { richText, t } from '@openkumi/client/i18n'
import { ScreenTitle } from '../../src/ScreenTitle'
import { wroteTo } from '../../src/share'
import { BarHead, NAME_ROOM, NamePill, TopFade } from '../../src/BotTop'
import { PILL_ROOM, SyncNote } from '../../src/SyncNote'
import { BotColors, type Theme, useTheme } from '../../src/theme'
import { useInFront } from '../../src/useInFront'
import { Bobbing, BotHead, FaceHead, Mascot } from '../../src/Mascot'
import { InTray, SubagentLine, SubagentTray, useNow } from '../../src/Subagents'
import { Toolbar } from '../../src/Toolbar'
import { chooseOne } from '../../src/dialogs'
import { ANDROID, BAR, MONO, useKeyboardUp } from '../../src/platform'

/** What one line of the chat shows. Tool results and the bot's private reasoning are left out on a phone. */
type Row =
  /** `id` is the message's, and `reaction` the emoji on it: the owner's on a reply of the bot's, the bot's on what the owner said. */
  | { key: string; kind: 'user' | 'bot' | 'notice'; text: string; error?: boolean; attachments?: Attachment[]; threadId?: string; onCall?: boolean; /** When it was written, and when it could be sent, for one that was late. */ late?: Said['late']; artifactId?: string; id?: number; reaction?: string; /** A reply the bot wrote unasked: what stands over it, and the message it goes back to. */ proactive?: ProactiveMark; back?: { text: string; itemId: number } | null }
  /** How the bot got to an answer, in one line: its steps, and what was said on the way (turns.ts). */
  | { key: string; kind: 'turn'; line: TurnLine<Row> }
  /** One thing the bot did, behind that line. */
  | { key: string; kind: 'step'; text: string }
  /** The subagents a turn started, behind that line. */
  | { key: string; kind: 'subagents'; spawned: Spawned[] }
  | { key: string; kind: 'page'; title: string; html: string; height: number }
  | { key: string; kind: 'artifact'; item: number; card: Extract<Item['data'], { type: 'artifact' }> }
  /** Files the bot showed its owner (show_files), kept by the conversation `threadId`. */
  | { key: string; kind: 'shown'; attachments: Attachment[]; threadId: string }
  /** What a subagent or a run of an automation came to, and when it said so. */
  | { key: string; kind: 'report'; report: Report; at: number }
  /** A call that ended: how long it lasted, and what was said on it. */
  | { key: string; kind: 'call'; seconds: number; lines: CallLine[]; at: number }
  /** What the bot asked its owner with ask_user: with what they answered (where the answer is, `at` its time), or what became of it. */
  | { key: string; kind: 'asked'; questions: Question[]; replies?: Reply[]; state?: AskedState; at?: number; /** The bot's emoji on the answers. */ reaction?: string }
  /** The bot asked for a secret: its owner types it here while the bot waits, and reads afterwards what became of it. */
  | { key: string; kind: 'secret'; ask: SecretAsk }
  /** A superpower the bot offers its owner: Activate (or Deactivate) while the bot waits, and afterwards what became of it. */
  | { key: string; kind: 'offer'; offer: PowerOffer }
  /** The owner's answer to something the bot asked them to allow: the card as answered, or a line. */
  | { key: string; kind: 'answered'; said: NonNullable<Said['approval']>; at: number }
  /** A message between bots: one that came from another bot (`from`), or one this bot sent (`to`). */
  | { key: string; kind: 'between'; at: number; from?: BotRef; to?: BotRef; text: string; replyWanted: boolean; /** Sent: it answers a message of that bot's. Came: this bot has answered it. */ answers?: boolean; answered?: boolean; messageKey?: string; attachments?: Attachment[]; threadId?: string; /** What the owner wrote to the bot that sent it, which came with it. */ userSaid?: OwnWords[]; /** Sent: what the owner wrote in that turn went with it. */ withWords?: boolean; /** What began it. */ origin?: Origin }
  /** What a run of an automation sent to other bots. */
  | { key: string; kind: 'runSent'; line: RunSent; at: number }
  /** What this bot asked another, with what came back (asks.ts). `threadId` is this conversation, which keeps the files of the answer. */
  | { key: string; kind: 'ask'; ask: Ask; threadId: string }
  /** What the bot posted in a channel when its owner asked it there, and how that work ended. */
  | { key: string; kind: 'posted'; posted: Extract<Item['data'], { type: 'posted' }>; at: number }
  /** A video going up to YouTube, and how far it got: `id` is its item's, which live progress is told by. */
  | { key: string; kind: 'upload'; id: number; upload: Upload; at: number }
  /** Work in an app the bot has OpenKumi follow (a T3 Code thread), and where it stands. */
  | { key: string; kind: 'follow'; follow: Follow; at: number }

/** Who a message the user did not write is from. */
/** A run's first message as a notice shows it: the prompt, then what its watch found changed. */
const brief = (text: string) => {
  const { prompt, change } = runBrief(text)
  return change ? `${prompt}\n\n${change}` : prompt
}

/** What work asked in a channel was given, as its first notice shows it: where, and what was asked, not what was said there before (channel-runs.ts on the server). */
const channelBrief = (text: string): string | null => {
  const asked = channelRequest(text)
  return asked && t('Asked in #{channel}: {asked}', { channel: asked.channel, asked: asked.request })
}

/** Whether a message, by its id, is what the row draws or holds. A question drawn with its answer is found by either of them. */
const shows = (row: Row, id: string) =>
  row.key === id ||
  (row.kind === 'ask' && [row.ask.at, row.ask.question?.id].some((x) => String(x) === id)) ||
  (row.kind === 'runSent' && row.line.ids.some((x) => String(x) === id)) ||
  (row.kind === 'turn' && holds(row.line, Number(id)))

function rows(items: Item[], running: boolean, open: Question[]): Row[] {
  const failed = new Set(items.flatMap(({ data: d }) => (d.type === 'function_call_output' && d.output.startsWith('Error:') ? [d.call_id] : [])))
  const outputs = new Map(items.flatMap(({ data: d }) => (d.type === 'function_call_output' ? [[d.call_id, d.output] as const] : [])))
  // How the subagents went, as the conversation says, for the ones older than the app was sent.
  const outcomes = outcomesIn(items)
  const spawned = (d: Extract<Item['data'], { type: 'function_call' }>) => {
    const made = spawnedBy(d, outputs.get(d.call_id))
    return made && { ...made, outcome: outcomes.get(made.id) }
  }
  // What stands on each message: the owner's emoji on the bot's replies, the bot's on what the owner said.
  const reactions = reactionsOf(items)
  // When each message was written: a proactive update says which day it goes back to.
  const written = writtenAt(items)
  // When each call came back, so that a turn can say how long it took.
  const ended = new Map(items.flatMap(({ data: d, createdAt }) => (d.type === 'function_call_output' ? [[d.call_id, createdAt] as const] : [])))
  // Everything the conversation shows, with what it is to its turn; which of it goes behind the turn's line is decided at the end.
  const pieces: Piece<Row>[] = []
  /** The subagents the steps so far started: a line of their own after the steps, once they are out of the tray. */
  let started: Spawned[] = []
  let startedIn = { id: 0, at: 0 }
  const flush = () => {
    if (started.length) pieces.push({ ...startedIn, node: { key: `s${startedIn.id}`, kind: 'subagents', spawned: started }, is: 'work' })
    started = []
  }
  // What this bot asked another and what came back are one row, where the answer is.
  const { asks, within, replied } = asksIn(items)
  const runLines = sentByRuns(items)
  /** What runs of automations sent: no part of what the bot did here, so it is not shown with its turns. */
  const fromRuns = new Set(items.flatMap(({ id, data: d }) => (d.type === 'sent' && d.run ? [id] : [])))
  // Likewise what it asked its owner (ask_user) and what they answered; what still waits is the card at the end.
  const asked = questionsIn(items, open, running)
  for (const item of items) {
    const { id, data: d, createdAt: at, threadId } = item
    const key = String(id)
    const step = (text: string, at: number) => pieces.push({ id, at, node: { key, kind: 'step', text }, is: 'step', label: text })
    const stays = (node: Row) => (flush(), pieces.push({ id, at, node, is: 'stays' }))
    const start = (node: Row | null) => (flush(), pieces.push({ id, at, node, is: 'start' }))
    const cause = (node: Row, cause: Cause, also?: number) => (flush(), pieces.push({ id, at, node, also, is: 'cause', cause }))
    // A question that was answered is shown with its answer. The turn that asked it keeps what was sent, too, unless a run of an automation sent it.
    if (runLines.within.has(id) || (within.has(id) && !(d.type === 'sent' && !d.run))) continue
    const line = runLines.lines.get(id)
    if (line) {
      stays({ key, kind: 'runSent', line, at })
      continue
    }
    const ask = asks.get(id)
    if (ask) {
      // By the question's key while it has one: the row stays as it was unfolded when the answer arrives.
      const row: Row = { key: ask.key ? `ask-${ask.key}` : key, kind: 'ask', ask, threadId }
      if (ask.answer) cause(row, { kind: 'bot', bot: ask.bot, how: 'answered' }, ask.question && fromRuns.has(ask.question.id) ? ask.question.id : undefined)
      // What a run of an automation asked is no part of what the bot is doing here.
      else if (d.type === 'sent' && d.run) stays(row)
      else (flush(), pieces.push({ id, at, node: row, is: 'sent', to: ask.bot }))
      continue
    }
    if (d.type === 'message' && d.role === 'assistant') {
      const reaction = reactionsOn(reactions, id).user
      const row: Row = { key, kind: 'bot', text: d.text, id, reaction, ...(d.proactive ? { proactive: d.proactive, back: goesBackTo(d.proactive, written) } : {}) }
      // One written unasked is no part of the turn before it.
      if (d.proactive) stays(row)
      else (flush(), pieces.push({ id, at, node: row, is: 'words', text: d.text, kept: !!reaction }))
    } else if (d.type === 'message') {
      const report = d.source === 'subagent' || d.source === 'automation' ? parseReport(d.text) : null
      const notice = (text: string): Row => ({ key, kind: 'notice', text })
      if (report) {
        const row: Row = { key, kind: 'report', report, at }
        // One that did not simply finish is for its owner to see.
        if (report.status !== 'completed') start(row)
        else cause(row, { kind: report.kind === 'subagent' ? 'subagent' : 'run', title: report.name })
      }
      // An answer that started an upload, or says how one ended, is the upload's card further on. It begins a turn all the same.
      else if (d.approval) start(shownAsUpload(d.approval) ? null : { key, kind: 'answered', said: d.approval, at })
      // The owner's answers to what the bot asked them: the questions with what they chose, not the message they went as.
      else if (asked.answers.has(id)) start({ key, kind: 'asked', ...asked.answers.get(id)!, at, reaction: reactionsOn(reactions, id).bot })
      // OpenKumi waking the bot once a superpower it offered was activated: its card says it all.
      else if (d.source === 'superpower') start(null)
      else if (d.source === 'bot') {
        const from = d.bot ?? { id: '', name: t('Another bot') }
        cause({ key, kind: 'between', at, from, text: d.text, replyWanted: !!d.replyWanted, answered: !!d.key && replied.has(d.key), messageKey: d.key, attachments: d.attachments, threadId, userSaid: d.userSaid, origin: d.origin }, { kind: 'bot', bot: from, how: d.replyWanted ? 'asked' : 'wrote' })
      }
      else if (d.source === 'user') start({ key, kind: 'user', text: d.text, attachments: d.attachments, threadId, onCall: d.via === 'call', late: d.late, artifactId: d.artifactId, id, reaction: reactionsOn(reactions, id).bot })
      // OpenKumi waking the bot about work it follows: a line, since the work's card says the rest.
      else if (d.source === 'follow' && d.follow) cause(notice(followNoteWords(d.follow)), { kind: 'follow', words: followNoteWords(d.follow) })
      else if (d.source === 'follow') start(notice(d.text.replace(/<\/?follow_update>/g, '').trim()))
      else start(notice((d.source === 'trigger' && channelBrief(d.text)) || t('{source, select, parent {From the chat above} subagent {From a subagent} trigger {Automation} other {From an automation}}: {text}', { source: d.source, text: d.source === 'trigger' ? brief(d.text) : d.text })))
    }
    else if (d.type === 'sent') {
      const row: Row = { key, kind: 'between', at, to: d.to, text: d.text, replyWanted: d.replyWanted, answers: !!d.answers, messageKey: d.key, attachments: d.attachments, threadId: d.threadId, withWords: !!d.userSaid, origin: d.origin }
      if (d.run) stays(row)
      else (flush(), pieces.push({ id, at, node: row, is: 'sent', to: d.to }))
    }
    // What the bot asked its owner is said to them, like a reply: it stands in the conversation, not among the steps. A call that failed asked nothing.
    // Answered, it is drawn with the answer; while it waits, it is the card at the end.
    else if (d.type === 'function_call' && d.name === 'ask_user' && (asked.hidden.has(id) || asked.unanswered.has(id))) {
      const left = asked.unanswered.get(id)
      if (left) stays({ key, kind: 'asked', ...left })
    }
    // A bot asking for a secret is answered in a card; one that could not be asked is a step like any that failed.
    else if (d.type === 'function_call' && isSecretAsk(d.name) && !failed.has(d.call_id)) stays({ key, kind: 'secret', ask: secretAsk(d, outputs.get(d.call_id), running) })
    // A superpower the bot offers is answered in a card; one that showed no card is a step like any other. Its bot, when it names none, is this conversation's.
    else if (d.type === 'function_call' && isPowerOffer(d.name) && powerOffer(d, outputs.get(d.call_id), running, '', threadId).state !== 'none') stays({ key, kind: 'offer', offer: powerOffer(d, outputs.get(d.call_id), running, '', threadId) })
    // A page stands for the call that showed it, files for the call that showed them, a message to another bot for the call that sent it, and an emoji on the owner's message for the call that put it there; the call is only listed when it failed.
    else if (d.type === 'function_call' && ((d.name !== 'show_page' && d.name !== 'save_artifact' && d.name !== 'propose_artifact_entry' && d.name !== 'show_files' && d.name !== 'message_bot' && d.name !== 'react') || failed.has(d.call_id))) {
      step(describe(d), ended.get(d.call_id) ?? at)
      const made = spawned(d)
      if (made) {
        started.push(made)
        startedIn = { id, at }
      }
    }
    else if (d.type === 'web_search_call') step(t('Search the web'), at)
    else if (d.type === 'page') stays({ key, kind: 'page', title: d.title, html: d.html, height: d.height })
    else if (d.type === 'artifact') stays({ key, kind: 'artifact', item: id, card: d })
    else if (d.type === 'shown') stays({ key, kind: 'shown', attachments: d.attachments, threadId })
    else if (d.type === 'posted') stays({ key, kind: 'posted', posted: d, at })
    else if (d.type === 'upload') stays({ key, kind: 'upload', id, upload: d, at })
    else if (d.type === 'follow') stays({ key, kind: 'follow', follow: d, at })
    else if (d.type === 'notice') stays({ key, kind: 'notice', text: d.text, error: d.level === 'error' })
    else if (d.type === 'summary') stays({ key, kind: 'notice', text: t('The conversation has grown long: the bot now works from a summary of its older part.') })
    // What was asked on a call is here as messages of its own; this is the call itself.
    else if (d.type === 'call') stays({ key, kind: 'call', seconds: d.seconds, lines: d.lines, at })
  }
  flush()
  return inTurns(pieces, running).map((entry) => ('line' in entry ? { key: entry.line.key, kind: 'turn', line: entry.line } : entry.piece.node))
}

/** Long press on a question one bot asked another, cut to a few lines: copy it. */
const offerCopy = (text: string) =>
  chooseOne({ options: [t('Copy'), t('Cancel')], cancelButtonIndex: 1 }, (choice) => {
    if (choice === 0) void copy(text)
  })

/** The subagents a turn started, as a line of their own once they are out of the tray. */
function TurnSubagents({ spawned, theme }: { spawned: Spawned[]; theme: Theme }) {
  return <SubagentLine spawned={spawned} theme={theme} open={useContext(OpenRun)} />
}

/** What the bot of the conversation is called, for the lines that name it. */
const BotName = createContext(t('the bot'))
/** The bot whose conversation this is, for what shows its face. */
const Whose = createContext<Bot | undefined>(undefined)
/** Brings a message of this conversation into view, by its id: what a proactive update goes back to. */
const GoTo = createContext<(itemId: number) => void>(() => {})

/** Opens a subagent's or a run's thread from its report. */
const OpenRun = createContext<(id: string) => void>(() => {})

/** What a report's card shows on its left: the app that started it, a page, the clock as it goes by, or a subagent's mark. */
function ReportTileMark({ tile, trouble, paused, theme }: { tile: ReportTile; trouble: boolean; paused: boolean; theme: Theme }) {
  const icon = usePowerIcon(tile.kind === 'app' ? tile.power || undefined : undefined)
  const plain = (child: React.ReactNode) => <View style={[styles.rcTile, { borderColor: theme.border, backgroundColor: theme.bubble }]}>{child}</View>
  return (
    <View>
      {tile.kind === 'app' ? (
        <SuperpowerIcon power={{ icon, name: tile.name }} size={RC_TILE} />
      ) : tile.kind === 'day' ? (
        <View style={[styles.rcTile, styles.rcDay, { borderColor: theme.border, backgroundColor: theme.card }]}>
          <Text style={[styles.rcMonth, { color: theme.err }]}>{tile.month}</Text>
          <Text style={[styles.rcDate, { color: theme.text }]}>{tile.day}</Text>
        </View>
      ) : tile.kind === 'face' ? (
        plain(<PathGlyph d={clockFace(tile.time)} size={19} color={theme.muted} />)
      ) : (
        plain(<Glyph name={tile.kind === 'page' ? 'globe' : tile.kind === 'loop' ? 'reload' : tile.kind === 'subagent' ? 'agents' : 'clock'} size={18} color={theme.muted} />)
      )}
      {trouble && (
        <View style={[styles.rcBadge, { backgroundColor: theme.err, borderColor: theme.card }]}>
          <Glyph name={paused ? 'pause' : 'x'} size={10} color="#ffffff" weight={3} />
        </View>
      )}
    </View>
  )
}

/** How big a report's tile is. */
const RC_TILE = 38

/**
 * What a subagent or a run of an automation came to. It arrives from outside the bot's turn, so it
 * sits in a card like a notification: what started it (the app it watches or that calls it, a web
 * page, the clock), its name, when, and the report's first lines; the arrow opens the run, and a
 * tap anywhere else unfolds the report. The bot's reply after it is what the owner reads. One that
 * failed, or a watch that was paused, starts unfolded. A paused watch ran nothing, so it has no
 * run to open, only its settings.
 */
function ReportCard({ row, theme, scale }: { row: Row & { kind: 'report' }; theme: Theme; scale: number }) {
  const open = useContext(OpenRun)
  const router = useRouter()
  const { report, at } = row
  const { kind, name, run, status, body } = report
  const automation = useStore((s) => (report.automation ? s.automations.find((a) => a.id === report.automation) : undefined))
  const zone = useStore((s) => s.about.timeZone)
  const trouble = reportTrouble(status)
  const [shown, setShown] = useState(trouble)
  const folds = !!body.trim()
  const state = reportState(status)
  const preview = reportPreview(body)
  const line = reportLine(report, automation, at, zone)
  return (
    <View style={[styles.reportCard, { borderColor: theme.border, backgroundColor: theme.card }]}>
      <View style={styles.rcRow}>
        <Pressable accessibilityRole="button" accessibilityState={folds ? { expanded: shown } : undefined} disabled={!folds} style={styles.rcFold} onPress={() => setShown(!shown)}>
          <ReportTileMark tile={reportTile(report, automation)} trouble={trouble} paused={status === 'paused'} theme={theme} />
          <View style={styles.rcMain}>
            <View style={styles.rcTop}>
              <Text style={{ flexShrink: 1, color: theme.text, fontSize: 15 * scale, lineHeight: 20 * scale, fontWeight: '600' }} numberOfLines={1}>{name}</Text>
              {!!state && <Text style={{ color: trouble ? theme.err : theme.muted, fontSize: 13 * scale, fontWeight: '500' }}>{state}</Text>}
            </View>
            {/* A long line is cut short before the time is. */}
            <View style={styles.rcLine}>
              <Text style={{ flexShrink: 1, color: theme.faint, fontSize: 12.5 * scale, lineHeight: 17 * scale }} numberOfLines={1}>{line.what}</Text>
              {!!line.when && <Text style={{ color: theme.faint, fontSize: 12.5 * scale, lineHeight: 17 * scale }}>{` · ${line.when}`}</Text>}
            </View>
            {!!preview && !shown && <Text style={{ marginTop: 2, color: theme.muted, fontSize: 14 * scale, lineHeight: 19 * scale }} numberOfLines={2}>{preview}</Text>}
          </View>
        </Pressable>
        {!!run && (
          <Pressable accessibilityRole="link" accessibilityLabel={t('{kind, select, subagent {Open the subagent} other {Open the run}}', { kind })} hitSlop={8} style={styles.rcGo} onPress={() => open(run)}>
            <Glyph name="arrow" size={17} color={theme.faint} />
          </Pressable>
        )}
      </View>
      {shown && folds && (
        <View style={styles.rcBody}>
          <Markdown text={body} />
          {!run && !!report.automation && (
            <Pressable accessibilityRole="link" hitSlop={8} style={styles.rcSettings} onPress={() => router.push({ pathname: '/automations/[id]', params: { id: report.automation! } })}>
              <Text style={{ color: theme.muted, fontSize: 13.5 * scale }}>{t('Automation settings')}</Text>
              <Glyph name="chevron" size={12} color={theme.muted} weight={2.2} />
            </Pressable>
          )}
        </View>
      )}
    </View>
  )
}

/**
 * What the bot posted in a channel when its owner asked it there, as automation runs report: where,
 * how it ended, what was asked, and what was posted, with the files that went with it. A link opens
 * the work it did, and one the channel. One that failed or was stopped starts unfolded.
 */
function PostedCard({ row, theme, scale }: { row: Row & { kind: 'posted' }; theme: Theme; scale: number }) {
  const router = useRouter()
  const open = useContext(OpenRun)
  const name = useContext(BotName)
  const { posted } = row
  const trouble = posted.outcome !== 'posted'
  const [shown, setShown] = useState(trouble)
  const [color, backgroundColor] = posted.outcome === 'posted' ? [theme.okText, theme.okTint] : posted.outcome === 'stopped' ? [theme.muted, theme.bubble] : [theme.err, theme.errTint]
  const word = posted.outcome === 'posted' ? t('Posted') : posted.outcome === 'stopped' ? t('Stopped') : t('Failed')
  return (
    <View style={[styles.report, { borderColor: theme.border }]}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: shown }} style={styles.reportFold} onPress={() => setShown(!shown)}>
        <View style={styles.reportKind}>
          <Text style={[styles.eyebrow, { color: theme.faint, flexShrink: 1 }]} numberOfLines={1}>{t('In #{channel} · {when}', { channel: posted.channel.name, when: momentFromToday(row.at) })}</Text>
          <View style={{ flex: 1 }} />
          <View style={[styles.chip, { backgroundColor }]}>
            {posted.outcome === 'posted' && <Glyph name="check" size={11} color={color} weight={2.2} />}
            <Text style={{ color, fontSize: 12, fontWeight: '500' }}>{word}</Text>
          </View>
        </View>
        <Text style={{ color: theme.text, fontSize: 15 * scale, lineHeight: 21 * scale, fontWeight: '600' }} numberOfLines={shown ? undefined : 2}>
          {posted.asked}
          <Text style={{ color: theme.faint, fontWeight: '400' }}>{`\u00a0${shown ? '⌃' : '⌄'}`}</Text>
        </Text>
      </Pressable>
      {shown && (
        <View style={[styles.reportBody, { borderTopColor: theme.border, gap: 6 }]}>
          <Text style={{ color: theme.muted, fontSize: 12.5 }}>{posted.outcome === 'posted' ? t('Posted in #{channel}', { channel: posted.channel.name }) : posted.outcome === 'stopped' ? t('Stopped before it posted') : t('Nothing was posted')}</Text>
          {!!posted.text && <View style={styles.mdEnd}><FileLinks.Provider value={null}><Markdown text={posted.text} /></FileLinks.Provider></View>}
          {!!posted.files?.length && <Text style={{ color: theme.muted, fontSize: 13 }}>{posted.files.map((f) => f.path).join(', ')}</Text>}
          <View style={styles.postedLinks}>
            {!!posted.threadId && (
              <Pressable accessibilityRole="link" hitSlop={8} style={styles.reportOpen} onPress={() => open(posted.threadId!)}>
                <Text style={{ color: theme.muted, fontSize: 13.5 }}>{t('What {name} did', { name })}</Text>
                <Glyph name="chevron" size={13} color={theme.faint} weight={2.2} />
              </Pressable>
            )}
            <View style={{ flex: 1 }} />
            <Pressable accessibilityRole="link" hitSlop={8} style={styles.reportOpen} onPress={() => router.push({ pathname: '/channel/[id]', params: { id: posted.channel.id } })}>
              <Text style={{ color: theme.muted, fontSize: 13.5 }}>{t('Open #{channel}', { channel: posted.channel.name })}</Text>
              <Glyph name="chevron" size={13} color={theme.faint} weight={2.2} />
            </Pressable>
          </View>
        </View>
      )}
    </View>
  )
}

/** A call that ended: how long it was, and what was said on it, to unfold. */
function CallCard({ row, theme, scale }: { row: Row & { kind: 'call' }; theme: Theme; scale: number }) {
  const name = useContext(BotName)
  const [shown, setShown] = useState(false)
  const folds = row.lines.length > 0
  return (
    <View style={[styles.report, { borderColor: theme.border }]}>
      <Pressable accessibilityRole="button" accessibilityState={folds ? { expanded: shown } : undefined} disabled={!folds} style={styles.reportFold} onPress={() => setShown(!shown)}>
        <View style={styles.reportKind}>
          <Glyph name="handset" size={12} color={theme.faint} />
          <Text style={[styles.eyebrow, { color: theme.faint }]} numberOfLines={1}>{t('Call · {when}', { when: momentFromToday(row.at) })}</Text>
        </View>
        <Text style={{ color: theme.text, fontSize: 15 * scale, lineHeight: 21 * scale }}>
          {t('Talked with {name} for {length}', { name, length: callLength(row.seconds).replace(/ /g, '\u00a0') })}
          {folds && <Text style={{ color: theme.faint }}>{`\u00a0${shown ? '⌃' : '⌄'}`}</Text>}
        </Text>
      </Pressable>
      {shown && folds && (
        <View style={[styles.reportBody, styles.callLines, { borderTopColor: theme.border }]}>
          {row.lines.map((line, i) => (
            <View key={i}>
              <Text style={[styles.eyebrow, { color: theme.faint }]}>{line.role === 'user' ? t('You') : name}</Text>
              <SelectableText style={{ color: line.role === 'user' ? theme.muted : theme.text, fontSize: 15 * scale, lineHeight: 21 * scale }}>{line.text}</SelectableText>
            </View>
          ))}
        </View>
      )}
    </View>
  )
}

/**
 * A bot asking for a secret (ask_secret): an API key, a password. While the bot waits, its owner
 * types the value here. It goes to the server and into the bot's vault, and is never part of the
 * conversation; afterwards the card says what became of it.
 */
function SecretCard({ row, theme, scale }: { row: Row & { kind: 'secret' }; theme: Theme; scale: number }) {
  const name = useContext(BotName)
  const { ask } = row
  const [value, setValue] = useState('')
  const [user, setUser] = useState(ask.user)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const act = (doing: Promise<unknown>) => {
    setBusy(true)
    setError('')
    doing.then(() => setValue(''), (e) => setError(e.message)).finally(() => setBusy(false))
  }
  const body = { color: theme.text, fontSize: 15 * scale, lineHeight: 21 * scale }
  const muted = (inside: React.ReactNode) => <Text style={{ color: theme.muted }}>{inside}</Text>
  const bold = (inside: React.ReactNode) => <Text style={{ color: theme.text, fontWeight: '600' }}>{inside}</Text>
  if (ask.state !== 'waiting') {
    return (
      <View style={[styles.report, styles.secret, { borderColor: theme.border }]}>
        <View style={styles.reportKind}>
          <Glyph name="key" size={12} color={theme.faint} />
          <Text style={[styles.eyebrow, { color: theme.faint }]}>{ask.login ? t('Login') : t('Secret')}</Text>
        </View>
        <Text style={body}>
          {ask.state === 'saved'
            ? ask.login
              ? richText('{what} <m>saved as the login “{secret}”, for {site}</m>', { what: ask.what, secret: ask.name, site: ask.site, m: muted })
              : richText('{what} <m>saved as “{secret}”, for {site}</m>', { what: ask.what, secret: ask.name, site: ask.site, m: muted })
            : ask.state === 'declined'
              ? richText('{what} <m>not given</m>', { what: ask.what, m: muted })
              : richText('{what} <m>not entered</m>', { what: ask.what, m: muted })}
        </Text>
      </View>
    )
  }
  const ready = !!value && (!ask.login || !!user.trim())
  const save = () => ready && !busy && act(ask.login ? answerSecret(ask.callId, value, user) : answerSecret(ask.callId, value))
  return (
    <View style={[styles.report, styles.secret, { borderColor: theme.muted }]}>
      <View style={styles.reportKind}>
        <Glyph name="key" size={12} color={theme.faint} />
        <Text style={[styles.eyebrow, { color: theme.faint }]} numberOfLines={1}>{ask.login ? t('{name} needs a login', { name }) : t('{name} needs a secret', { name })}</Text>
      </View>
      <Text style={[body, { fontWeight: '600' }]}>{ask.what}</Text>
      {ask.login ? (
        <Text style={{ color: theme.muted, fontSize: 13.5 * scale, lineHeight: 19 * scale }}>
          {richText('The password is kept encrypted as “{secret}”{replaces, select, yes {, in place of the one it has} other {}}. {name} signs in to <b>{site}</b> with it by itself, without seeing it, whenever the site has signed it out.', { secret: ask.name, replaces: ask.replaces ? 'yes' : 'no', name, site: ask.site, b: bold })}
        </Text>
      ) : (
        <Text style={{ color: theme.muted, fontSize: 13.5 * scale, lineHeight: 19 * scale }}>
          {richText('It is kept encrypted as “{secret}”{replaces, select, yes {, in place of the one it has} other {}}. {name} uses it without seeing it, and it is sent only to <b>{site}</b>.', { secret: ask.name, replaces: ask.replaces ? 'yes' : 'no', name, site: ask.site, b: bold })}
        </Text>
      )}
      {!!ask.where && (
        <Pressable accessibilityRole="link" hitSlop={6} onPress={() => void Linking.openURL(ask.where!)}>
          <Text style={{ color: theme.text, fontSize: 13.5 * scale, textDecorationLine: 'underline' }}>{t('Where to find it')}</Text>
        </Pressable>
      )}
      {ask.login && (
        <TextInput
          accessibilityLabel={t('User name: {what}', { what: ask.what })}
          style={[styles.secretInput, { color: theme.text, borderColor: theme.border, backgroundColor: theme.bg }]}
          placeholder={t('User name or e-mail')}
          placeholderTextColor={theme.faint}
          // The bot's account, not the phone owner's: the phone is not to offer theirs, nor to keep this one.
          textContentType="none"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          keyboardType="email-address"
          returnKeyType="next"
          editable={!busy}
          value={user}
          onChangeText={setUser}
        />
      )}
      <TextInput
        accessibilityLabel={ask.login ? t('Password: {what}', { what: ask.what }) : ask.what}
        style={[styles.secretInput, { color: theme.text, borderColor: theme.border, backgroundColor: theme.bg }]}
        placeholder={ask.login ? t('Password') : t('Paste or type it here')}
        placeholderTextColor={theme.faint}
        secureTextEntry
        // Not a password of the phone's owner: said to be a one-time code, the phone neither offers one of its own nor asks to keep this one in Passwords.
        textContentType="oneTimeCode"
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        returnKeyType="done"
        editable={!busy}
        value={value}
        onChangeText={setValue}
        onSubmitEditing={save}
      />
      <View style={styles.secretButtons}>
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: !ready || busy }} disabled={!ready || busy} style={[styles.pill, { borderColor: 'transparent', backgroundColor: theme.primary, opacity: !ready || busy ? 0.4 : 1 }]} onPress={save}>
          <Text style={{ color: theme.onPrimary, fontSize: 14, fontWeight: '600' }}>{t('Save')}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" disabled={busy} hitSlop={6} style={[styles.pill, { borderColor: theme.border }]} onPress={() => act(declineSecret(ask.callId))}>
          <Text style={{ color: theme.text, fontSize: 14 }}>{t('Not now')}</Text>
        </Pressable>
      </View>
      {!!error && <Text style={{ color: theme.err, fontSize: 13 }}>{error}</Text>}
    </View>
  )
}

/**
 * A superpower the bot offers its owner (activate_superpower, deactivate_superpower): what it is, for
 * which bot and why. Nothing happens without the owner's tap: Activate opens the superpower's page for
 * that bot, which signs it in as it does from settings, and the card is done once it is active.
 * Afterwards it says what became of it.
 */
function OfferCard({ row, theme, scale }: { row: Row & { kind: 'offer' }; theme: Theme; scale: number }) {
  const router = useRouter()
  const whose = useContext(Whose)
  const { offer } = row
  const waiting = offer.state === 'waiting'
  // Its buttons work only once the server has taken the card, for the bot and the superpower it took it for.
  const accepted = useAcceptedOffer(offer)
  const { superpowers } = useSuperpowers()
  const power = offeredPower(superpowers, accepted?.power ?? offer.power)
  const botId = accepted?.botId ?? (offer.botId || whose?.id || '')
  const bot = useStore((s) => offeredBot(s.bots, botId))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const names = { power: power?.name ?? offer.power, bot: bot?.name ?? botId }
  const act = (doing: Promise<unknown>) => {
    setBusy(true)
    setError('')
    doing.catch((e) => setError(e.message)).finally(() => setBusy(false))
  }
  const open = () => accepted && power && bot && router.push({ pathname: '/superpowers/[botId]/[id]', params: { botId: bot.id, id: power.id } })
  const ended =
    offer.state === 'done' ? (offer.on ? t('{power} is active for {bot}.', names) : t('{power} is no longer active for {bot}.', names))
    : offer.state === 'declined' ? t('You said not now.')
    : t('Not answered.')
  const small = { color: theme.muted, fontSize: 13.5 * scale, lineHeight: 19 * scale }
  return (
    <View style={[styles.report, styles.secret, { borderColor: waiting ? theme.muted : theme.border }]}>
      <View style={styles.offerHead}>
        <SuperpowerIcon power={power ?? { icon: '', name: names.power }} size={26} />
        <Text style={{ flex: 1, color: theme.muted, fontSize: 14 * scale }} numberOfLines={1}>
          <Text style={{ color: theme.text, fontWeight: '600' }}>{names.power}</Text> · {offer.on ? t('Superpower for {bot}', names) : t('Deactivate for {bot}', names)}
        </Text>
      </View>
      {waiting && !!power && offer.on && <Text style={{ color: theme.text, fontSize: 15 * scale, lineHeight: 21 * scale }}>{power.tagline}</Text>}
      {!!offer.why && <Text style={[small, styles.offerWhy, { borderLeftColor: theme.border }]}>{offer.why}</Text>}
      {waiting && !offer.on && !!power?.signIn && <Text style={small}>{t('Its sign-in to {power} is forgotten.', names)}</Text>}
      {!waiting && (
        <View style={styles.offerEnded}>
          {offer.state === 'done' && <Glyph name="check" size={13} color={theme.ok} />}
          <Text style={small}>{ended}</Text>
        </View>
      )}
      {waiting && (
        <View style={styles.secretButtons}>
          {offer.on ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t('Activate superpower: {power} for {bot}', names)} accessibilityState={{ disabled: !accepted || !power || !bot }} disabled={!accepted || !power || !bot} style={[styles.pill, { borderColor: 'transparent', backgroundColor: theme.primary, opacity: !accepted || !power || !bot ? 0.4 : 1 }]} onPress={open}>
              <Text style={{ color: theme.onPrimary, fontSize: 14, fontWeight: '600' }}>{t('Activate')}</Text>
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('Deactivate superpower: {power} for {bot}', names)}
              accessibilityState={{ disabled: !accepted || !bot || busy }}
              disabled={!accepted || !bot || busy}
              style={[styles.pill, { borderColor: 'transparent', backgroundColor: theme.primary, opacity: !accepted || !bot || busy ? 0.4 : 1 }]}
              onPress={() => accepted && act(api('PUT', `/api/bots/${encodeURIComponent(accepted.botId)}/superpowers/${encodeURIComponent(accepted.power)}`, { on: false }))}
            >
              <Text style={{ color: theme.onPrimary, fontSize: 14, fontWeight: '600' }}>{t('Deactivate')}</Text>
            </Pressable>
          )}
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: !accepted || busy }} disabled={!accepted || busy} hitSlop={6} style={[styles.pill, { borderColor: theme.border, opacity: !accepted ? 0.4 : 1 }]} onPress={() => act(declineOffer(offer))}>
            <Text style={{ color: theme.text, fontSize: 14 }}>{t('Not now')}</Text>
          </Pressable>
        </View>
      )}
      {!!accepted && !bot && <Text style={{ color: theme.err, fontSize: 13 }}>{t('That bot is not here any more.')}</Text>}
      {!!error && <Text style={{ color: theme.err, fontSize: 13 }}>{error}</Text>}
    </View>
  )
}

/** The line over a proactive update: whose it is, that nobody asked for it, and the day of the message it goes back to, which pressing it shows. */
function ProactiveLine({ row, theme }: { row: Row & { kind: 'bot' }; theme: Theme }) {
  const bot = useContext(Whose)
  const goTo = useContext(GoTo)
  const dot = <Text style={{ color: theme.faint, fontSize: 12 }}>·</Text>
  return (
    <View style={styles.proactiveLine}>
      <FaceHead bot={bot} size={20} />
      <Text style={{ color: theme.muted, fontSize: 12, fontWeight: '600' }}>{PROACTIVE_UPDATE}</Text>
      {row.back && (
        <>
          {dot}
          <Pressable accessibilityRole="link" accessibilityHint={t('Shows the message it goes back to')} hitSlop={8} onPress={() => goTo(row.back!.itemId)}>
            <Text style={{ color: theme.faint, fontSize: 12, textDecorationLine: 'underline' }}>{row.back.text}</Text>
          </Pressable>
        </>
      )}
      {row.proactive?.searched && <>{dot}<Text style={{ color: theme.faint, fontSize: 12 }}>{t('looked it up')}</Text></>}
    </View>
  )
}

/** Under a proactive update that looked something up: the pages it names, each opened in the browser. */
function Sources({ sources, theme }: { sources: NonNullable<ProactiveMark['sources']>; theme: Theme }) {
  return (
    <View style={styles.sources}>
      {sources.map((source) => (
        <Pressable key={source.url} accessibilityRole="link" style={[styles.source, { borderColor: theme.border }]} onPress={() => void Linking.openURL(source.url).catch(() => {})}>
          <Glyph name="globe" size={12} color={theme.muted} weight={1.8} />
          <Text style={{ color: theme.muted, fontSize: 12 }} numberOfLines={1}>{source.title}</Text>
        </Pressable>
      ))}
    </View>
  )
}

/** Under a proactive update: has the bot stop following what it is about, so it is not raised again. */
function StopFollowing({ mark, theme }: { mark: ProactiveMark; theme: Theme }) {
  const bot = useContext(Whose)
  const [busy, setBusy] = useState(false)
  if (!mark.thing || !bot) return null
  if (mark.stopped) return <Text style={{ color: theme.faint, fontSize: 13 }}>{t('No longer following this')}</Text>
  const stop = () => {
    setBusy(true)
    stopFollowing(bot.id, mark.thing!).catch((e) => Alert.alert(t('Not stopped'), (e as Error).message)).finally(() => setBusy(false))
  }
  return (
    <Pressable accessibilityRole="button" accessibilityHint={t('It will not raise this again')} disabled={busy} hitSlop={10} style={styles.copy} onPress={stop}>
      <Text style={{ color: theme.faint, fontSize: 13 }}>{t('Stop following this')}</Text>
    </Pressable>
  )
}

/** Under a reply: copy all of it. Its words can also be selected where they are (src/Markdown.tsx). */
function CopyReply({ text, theme }: { text: string; theme: Theme }) {
  const [copied, setCopied] = useState(false)
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t('Copy reply')} hitSlop={10} style={styles.copy} onPress={() => copy(text).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1500)))}>
      <Text style={{ color: theme.faint, fontSize: 13 }}>{copied ? t('Copied') : t('Copy')}</Text>
    </Pressable>
  )
}

/** In place of a conversation this phone has no copy of, while it cannot be fetched. It can be written to all the same. */
function NotHere() {
  const theme = useTheme()
  return <Text style={[styles.notHere, { color: theme.muted }]}>{t('What was said here shows once your computer can be reached.')}</Text>
}

/** Shows a text file that was sent, by its name, in the sheet the chat opens files in. */
const ShowText = createContext<(name: string, text: string) => void>(() => {})

/** What the owner said: the files they sent, then their words. */
function ArtifactLabel({ id, theme }: { id: string; theme: Theme }) {
  const label = useArtifactLabel(id)
  return (
    <View style={styles.onCall}>
      <Glyph name="layers" size={12} color={theme.faint} />
      <Text style={[styles.eyebrow, { color: theme.faint, flexShrink: 1 }]}>{label}</Text>
    </View>
  )
}

function Said({ row, theme, scale }: { row: Row & { kind: 'user' }; theme: Theme; scale: number }) {
  const show = useContext(ShowText)
  const name = useContext(BotName)
  const late = lateLine(row.late)
  return (
    <View style={styles.said}>
      {!!row.attachments?.length && (
        // With no words, what the bot put on the message sits on the corner of its files.
        <View style={!row.text && !!row.reaction ? styles.reacted : undefined}>
          <SentFiles threadId={row.threadId!} files={row.attachments} show={show} />
          {!row.text && !!row.reaction && <BotReaction emoji={row.reaction} name={name} theme={theme} />}
        </View>
      )}
      {row.artifactId && <ArtifactLabel id={row.artifactId} theme={theme} />}
      {/* Said out loud, on a call: the voice passed it on, and read the answer out. */}
      {row.onCall && (
        <View style={styles.onCall}>
          <Glyph name="handset" size={11} color={theme.faint} />
          <Text style={[styles.eyebrow, { color: theme.faint }]}>{t('On a call')}</Text>
        </View>
      )}
      {!!row.text && (
        <View style={[styles.user, { backgroundColor: theme.bubble }, !!row.reaction && styles.reacted]}>
          <Markdown text={row.text} own />
          {/* What the bot put on it sits on its corner. */}
          {!!row.reaction && <BotReaction emoji={row.reaction} name={name} theme={theme} />}
        </View>
      )}
      {!!late && <Text style={[styles.late, { color: theme.faint }]}>{late}</Text>}
    </View>
  )
}

/** Opens the other end of a message between bots: the same message, in the other bot's conversation. */
const OpenOtherEnd = createContext<(row: Row & { kind: 'between' }) => void>(() => {})

/** The chip on a card between bots: how it stands, in a word. */
function CardChip({ state, theme }: { state: CardState; theme: Theme }) {
  const tone = state === 'read' || state === 'answered' ? 'ok' : state === 'held' || state === 'working' ? 'warn' : state === 'asks' ? 'asks' : 'quiet'
  const [color, backgroundColor] = tone === 'ok' ? [theme.okText, theme.okTint] : tone === 'warn' ? [theme.runText, theme.runTint] : tone === 'asks' ? [theme.freshText, theme.freshTint] : [theme.muted, theme.bubble]
  return (
    <View style={[styles.chip, { backgroundColor }]}>
      {state === 'working' ? <ActivityIndicator size="small" color={theme.run} style={styles.chipSpin} /> : tone === 'ok' ? <Glyph name="check" size={11} color={color} weight={2.2} /> : state === 'unread' ? <Glyph name="clock" size={11} color={color} /> : null}
      <Text style={{ color, fontSize: 12, fontWeight: '500' }}>{CARD_WORDS[state]}</Text>
    </View>
  )
}

/**
 * The card a message between bots is drawn in, as on the computer: a header with the other bot's
 * head and name, what the card is, how it stands and when; what it holds; a footer. The header and
 * the arrow open the other end, in that bot's conversation.
 */
function BotCard({ other, what, state, at, open, foot, folded = false, origin, theme, scale, children }: { other: BotRef; what: string; state: CardState; at: number; open: () => void; foot?: React.ReactNode; /** Only its header and a line: no footer, and not what began it. */ folded?: boolean; origin?: Origin; theme: Theme; scale: number; children: React.ReactNode }) {
  const bot = useStore((s) => s.bots).find((b) => b.id === other.id)
  return (
    <View style={[styles.card, { borderColor: theme.border, backgroundColor: theme.card }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${other.name}, ${what}, ${CARD_WORDS[state]}`}
        accessibilityHint={t('Opens it in {name}’s conversation', { name: other.name })}
        onPress={open}
        style={[styles.cardHead, { borderBottomColor: theme.border, backgroundColor: theme.side }]}
      >
        <BotHead bot={bot} size={22} />
        {/* The name and what it is, a line each: beside the chip, the phone has no room for both. */}
        <View style={{ flex: 1 }}>
          <Text style={{ color: theme.text, fontSize: 14 * scale, fontWeight: '600' }} numberOfLines={1}>{other.name}</Text>
          <Text style={{ color: theme.muted, fontSize: 12.5 * scale }} numberOfLines={1}>{what}</Text>
        </View>
        <CardChip state={state} theme={theme} />
        {at > 0 && <Text style={{ color: theme.faint, fontSize: 12, fontVariant: ['tabular-nums'] }}>{cardTime(at)}</Text>}
      </Pressable>
      {origin && !folded && <StartedBy origin={origin} theme={theme} scale={scale} />}
      {children}
      {!folded && (
        <View style={[styles.cardFoot, { borderTopColor: theme.border }]}>
          {foot}
          <View style={{ flex: 1 }} />
          <Pressable accessibilityRole="button" accessibilityLabel={t('In {name}’s conversation', { name: other.name })} hitSlop={10} onPress={open}>
            <Glyph name="chevron" size={15} color={theme.faint} />
          </Pressable>
        </View>
      )}
    </View>
  )
}

/** Opens what began a message between bots. */
const OpenOrigin = createContext<(origin: Origin) => void>(() => {})

/** What began a message between bots, however many bots passed it on: opens the automation's run, or what the owner wrote. */
function StartedBy({ origin, theme, scale }: { origin: Origin; theme: Theme; scale: number }) {
  const open = useContext(OpenOrigin)
  return (
    <Pressable accessibilityRole={origin.threadId ? 'button' : undefined} disabled={!origin.threadId} onPress={() => open(origin)} style={[styles.cardOrigin, { borderBottomColor: theme.border }]}>
      <Glyph name={origin.kind === 'automation' ? 'clock' : origin.via === 'call' ? 'handset' : 'compose'} size={13} color={theme.faint} />
      <Text style={{ flexShrink: 1, color: theme.muted, fontSize: 13 * scale }}>{originWords(origin, (name) => <Text style={{ color: theme.text, fontWeight: '500' }}>{name}</Text>)}</Text>
      {!!origin.threadId && <Glyph name="chevron" size={12} color={theme.faint} />}
    </Pressable>
  )
}

/** What a run of an automation sent to other bots, in a line: opens the run, which has the messages. */
function RunSentLine({ row, theme, scale }: { row: Row & { kind: 'runSent' }; theme: Theme; scale: number }) {
  const open = useContext(OpenRun)
  return (
    <Pressable accessibilityRole="button" hitSlop={6} onPress={() => open(row.line.run.id)} style={styles.runSent}>
      <Glyph name="arrow" size={13} color={theme.faint} />
      <Text style={{ flex: 1, color: theme.muted, fontSize: 13 * scale }}>{runSentWords(row.line, (name) => <Text style={{ color: theme.text, fontWeight: '500' }}>{name}</Text>)}</Text>
      <Text style={{ color: theme.faint, fontSize: 12, fontVariant: ['tabular-nums'] }}>{cardTime(row.at)}</Text>
      <Glyph name="chevron" size={12} color={theme.faint} />
    </Pressable>
  )
}

/**
 * How tall each card's words came out in this conversation and whether they were opened, by its
 * line: the list draws a card afresh each time it comes back into view, and it comes back as it
 * was, not whole first and cut a moment later, which would change its height under the list. A
 * question's card keeps here whether it was unfolded; it has no height to keep.
 */
type Seen = Map<string, { height?: number; whole: boolean; /** The message behind a turn's line that it was opened for. */ met?: { id: string } }>
const WordsSeen = createContext<Seen>(new Map())

/** The message this conversation was opened for (the other end of a message between bots), or was last brought to, by its id. */
const Sought = createContext<{ id: string } | undefined>(undefined)

/** Words a bot wrote, cut to a few lines when they run long, with a way to read them all. They are selected where they are, as a reply's are. */
function CardWords({ line, text, theirs, theme, scale }: { /** The row's key. */ line: string; text: string; /** Another bot's: a link to a file in it is to that bot's workspace, so it opens nothing here. */ theirs: boolean; theme: Theme; scale: number }) {
  const seen = useContext(WordsSeen)
  const [height, setHeight] = useState(() => seen.get(line)?.height)
  const [whole, setWhole] = useState(() => seen.get(line)?.whole ?? false)
  // About seven lines of the conversation's text; cut only when there is a good deal more.
  const limit = 161 * scale
  const long = height !== undefined && height > limit * 1.25
  const cut = long && !whole
  const measured = (next: number) => (seen.set(line, { height: next, whole }), setHeight(next))
  const open = (next: boolean) => (seen.set(line, { height: height ?? 0, whole: next }), setWhole(next))
  const words = <Markdown text={text} />
  return (
    <>
      <View style={cut ? { height: limit, overflow: 'hidden' } : styles.mdEnd}>
        {/* Cut, the words lie over the box, not in it: in it, the box's height squeezed how tall they measured (a
            paragraph with line breaks came out shorter than the cut), so the card took them for short, drew them
            whole, measured them long and cut them again, every frame. */}
        <View style={cut && styles.cutWords} onLayout={(e) => measured(e.nativeEvent.layout.height)}>{theirs ? <FileLinks.Provider value={null}>{words}</FileLinks.Provider> : words}</View>
      </View>
      {long && (
        <Pressable accessibilityRole="button" hitSlop={8} onPress={() => open(!whole)}>
          <Text style={{ color: theme.muted, fontSize: 13.5, fontWeight: '500' }}>{whole ? t('Show less ⌃') : t('Show the whole message ⌄')}</Text>
        </Pressable>
      )}
    </>
  )
}

/** What the bot waits for right now, when it does, for the line of the turn under way. */
const Doing = createContext('')

/** Where the message looked for is drawn when it is behind a turn's line: the line's own view and, in it, the message's. */
type Place = Record<'line' | 'piece', ComponentRef<typeof View> | null>
const SoughtAt = createContext<Place>({ line: null, piece: null })

/**
 * How the bot got to its answer, in one line over it: what set the turn off, how many steps it took
 * and for how long. A tap unfolds all of it, in order. While the bot is at it, the line says what it
 * said last and what it is doing.
 */
function Turn({ row, theme, scale }: { row: Row & { kind: 'turn' }; theme: Theme; scale: number }) {
  const { line } = row
  const bot = useContext(Whose)
  const bots = useStore((s) => s.bots)
  const doing = useContext(Doing)
  const seen = useContext(WordsSeen)
  const sought = useContext(Sought)
  const soughtAt = useContext(SoughtAt)
  const [open, setOpen] = useState(() => seen.get(row.key)?.whole ?? false)
  const unfold = (next: boolean) => (seen.set(row.key, { ...seen.get(row.key), whole: next }), setOpen(next))
  // Each time a message behind it is looked for, it opens; after that it stays as it is left.
  const target = sought && holds(line, Number(sought.id)) ? sought : undefined
  if (target && seen.get(row.key)?.met !== target) {
    seen.set(row.key, { whole: true, met: target })
    if (!open) setOpen(true)
  }
  const now = useNow(!!line.live)
  const b = (inside: React.ReactNode) => <Text style={{ color: theme.text, fontWeight: '500' }}>{inside}</Text>
  const live = line.live && liveParts(line, doing, now, b)
  const mark = lineMark(line)
  const other = 'bot' in mark ? bots.find((x) => x.id === mark.bot.id) : undefined
  return (
    <View style={styles.turn} collapsable={false} ref={target ? (view) => void (soughtAt.line = view) : undefined}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} hitSlop={6} onPress={() => unfold(!open)} style={styles.turnHead}>
        {live && bot ? <Bobbing><BotHead bot={bot} size={24} sign={false} /></Bobbing> : other ? <BotHead bot={other} size={18} /> : <Glyph name={'icon' in mark ? mark.icon : 'agents'} size={15} color={theme.muted} />}
        {live ? (
          <View style={styles.turnLive}>
            <Text style={{ color: theme.text, fontSize: 14 * scale, lineHeight: 19 * scale }} numberOfLines={1}>{live.now}</Text>
            <Text style={{ color: theme.muted, fontSize: 12.5 * scale, lineHeight: 17 * scale, fontVariant: ['tabular-nums'] }} numberOfLines={1}>{live.then.join(' · ')}</Text>
          </View>
        ) : (
          <Text style={{ flexShrink: 1, color: theme.muted, fontSize: 13.5 * scale, lineHeight: 19 * scale }} numberOfLines={1}>{lineParts(line, b).map((part, i) => <Fragment key={i}>{i > 0 && ' · '}{part}</Fragment>)}</Text>
        )}
        <Glyph name={open ? 'down' : 'chevron'} size={12} color={theme.faint} weight={2.2} />
      </Pressable>
      {open && (
        <View style={[styles.turnBody, { borderLeftColor: theme.border }]}>
          {line.pieces.map((piece) => piece.node && (
            <View key={piece.node.key} collapsable={false} ref={target && (piece.id === Number(target.id) || piece.also === Number(target.id)) ? (view) => void (soughtAt.piece = view) : undefined}>
              {piece.is === 'words' ? <View style={styles.turnSaid}><Markdown text={piece.text} /></View> : <Line row={piece.node} theme={theme} scale={scale} />}
            </View>
          ))}
        </View>
      )}
    </View>
  )
}

/**
 * A message between bots that is not a question shown with its answer: one this bot sent (`to`),
 * read there or still waiting its turn, or one that came to it (`from`), which may ask for a reply
 * that this bot has given.
 */
function Between({ row, theme, scale }: { row: Row & { kind: 'between' }; theme: Theme; scale: number }) {
  const open = useContext(OpenOtherEnd)
  const show = useContext(ShowText)
  const me = useContext(BotName)
  const threads = useStore((s) => s.threads)
  const queue = useStore((s) => s.queue)
  const other = (row.to ?? row.from)!
  const state = row.to ? sentState(row.messageKey, row.threadId ?? '', threads, queue) : receivedState(row.replyWanted, row.messageKey, new Set(row.answered && row.messageKey ? [row.messageKey] : []))
  const what = cardWhat({ sent: !!row.to, me, question: row.replyWanted, reply: !!row.answers })
  return (
    <BotCard other={other} what={what} state={state} at={row.at} open={() => open(row)} foot={row.withWords && <YourWords theme={theme} />} origin={row.origin} theme={theme} scale={scale}>
      <View style={styles.cardBody}>
        <CardWords line={row.key} text={row.text} theirs={!!row.from} theme={theme} scale={scale} />
        {row.userSaid?.map((said) => (
          <View key={said.at} style={[styles.ownWords, { backgroundColor: theme.okTint, borderColor: theme.okText }]}>
            <Text style={{ color: theme.okText, fontSize: 12.5, fontWeight: '600' }}>{t('✓ What you wrote to {name}, {when}', { name: other.name, when: moment(said.at) })}</Text>
            <Text style={{ color: theme.text, fontSize: 15 * scale, lineHeight: 21 * scale }}>{said.text}</Text>
          </View>
        ))}
        {/* The files that went with it are kept by the conversation it was sent to. */}
        {!!row.attachments?.length && <SentFiles threadId={row.threadId!} files={row.attachments} show={show} side="start" />}
      </View>
    </BotCard>
  )
}

/** In a card's footer: what the owner wrote in that turn went with the message, as their own words. */
const YourWords = ({ theme }: { theme: Theme }) => <Text style={{ color: theme.okText, fontSize: 12.5 }}>{t('✓ Your words went with it')}</Text>

/** Copies the other bot's answer, in the card's footer. */
function CopyAnswer({ text, theme }: { text: string; theme: Theme }) {
  const [copied, setCopied] = useState(false)
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t('Copy answer')} hitSlop={10} onPress={() => copy(text).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1500)))}>
      <Text style={{ color: theme.faint, fontSize: 13 }}>{copied ? t('Copied') : t('Copy answer')}</Text>
    </Pressable>
  )
}

/**
 * What this bot asked another, with what came back, in one card: the question, what the other bot
 * did (asked of the server when unfolded, from its own conversation) and its answer in its own
 * words. Until it has answered, the chip says how the question stands.
 */
function AskCard({ row, theme, scale }: { row: Row & { kind: 'ask' }; theme: Theme; scale: number }) {
  const { ask } = row
  const { question, answer } = ask
  const open = useContext(OpenOtherEnd)
  const show = useContext(ShowText)
  const asker = useContext(BotName)
  const threads = useStore((s) => s.threads)
  const queue = useStore((s) => s.queue)
  // Its conversation being at work does not say it is at work on this: the server is asked.
  const state = askState(ask, threads, queue, useAnswering(ask.key, mayBeAnswering(ask, threads), question?.threadId))
  const [whole, setWhole] = useState(false)
  // Answered, the card folds to its header and the answer's first line: the bot that asked says what came of it right
  // after, so the whole of it is only a tap away. It stays as it is left, and one this conversation was opened for opens.
  const seen = useContext(WordsSeen)
  const sought = useContext(Sought)
  const [opened, setOpened] = useState(() => seen.get(row.key)?.whole ?? false)
  const unfold = (next: boolean) => (seen.set(row.key, { whole: next }), setOpened(next))
  // Sought, it opens once (also when the answer it is sought by comes after the card was drawn); after that it stays as it is left.
  if (!seen.has(row.key) && !!sought && [ask.at, question?.id].some((id) => String(id) === sought.id)) unfold(true)
  const preview = answer ? reportPreview(answer.text) : ''
  const folds = !!preview
  const folded = folds && !opened
  // The question as that bot got it; for an answer without its question here, that bot's record of the answer.
  const other = (): Row & { kind: 'between' } => ({ key: row.key, kind: 'between', at: 0, text: '', replyWanted: false, ...(ask.key ? { to: ask.bot, messageKey: ask.key } : { from: ask.bot, messageKey: answer?.key }) })
  const what = question ? cardWhat({ sent: true, me: asker, question: true }) : cardWhat({ sent: false, me: asker, reply: true })
  const foot = (
    <>
      {question?.withWords && <YourWords theme={theme} />}
      {answer && <CopyAnswer text={answer.text} theme={theme} />}
    </>
  )
  return (
    <BotCard other={ask.bot} what={what} state={ASK_CARD[state]} at={answer?.at ?? question?.at ?? 0} open={() => open(other())} foot={foot} folded={folded} origin={ask.origin} theme={theme} scale={scale}>
      {folded && (
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: false }} accessibilityLabel={preview} onPress={() => unfold(true)} style={styles.cardFold}>
          <Text style={{ flex: 1, color: theme.muted, fontSize: 14 * scale, lineHeight: 20 * scale }} numberOfLines={1}>{preview}</Text>
          <Glyph name="down" size={13} color={theme.faint} weight={2.2} />
        </Pressable>
      )}
      {question && !folded && (
        <View style={[styles.cardQuestion, { borderBottomColor: theme.border }]}>
          <Text style={{ color: theme.faint, fontSize: 12.5 }}>{t('{name} asked', { name: asker })}</Text>
          {/* A long question is cut to a few lines; a tap shows all of it, and cuts it again. */}
          <Text style={{ color: theme.muted, fontSize: 14 * scale, lineHeight: 20 * scale }} numberOfLines={whole ? undefined : 4} onPress={() => setWhole(!whole)} onLongPress={() => offerCopy(question.text)}>
            {question.text}
          </Text>
          {!!question.files?.length && <SentFiles threadId={question.threadId} files={question.files} show={show} side="start" />}
        </View>
      )}
      {!folded && ((ask.key && hasWork(state)) || answer) ? (
        <View style={styles.cardBody}>
          {ask.key && hasWork(state) && <AskWork askKey={ask.key} name={ask.bot.name} live={state === 'working'} upTo={answer?.id ?? 0} theme={theme} />}
          {/* A link to a file in the other bot's answer is to its workspace, not this bot's: it does not open one here. */}
          {answer && <View style={styles.mdEnd}><FileLinks.Provider value={null}><Markdown text={answer.text} /></FileLinks.Provider></View>}
          {!!answer?.files?.length && <SentFiles threadId={row.threadId} files={answer.files} show={show} side="start" />}
          {folds && (
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: true }} hitSlop={8} onPress={() => unfold(false)}>
              <Text style={{ color: theme.muted, fontSize: 13.5, fontWeight: '500' }}>{t('Show less ⌃')}</Text>
            </Pressable>
          )}
        </View>
      ) : null}
    </BotCard>
  )
}

/** What the bot that was asked did before it answered, a line each: fetched when unfolded, and again when its turn ends or its answer arrives while it is. */
function AskWork({ askKey, name, live, upTo, theme }: { askKey: string; name: string; live: boolean; upTo: number; theme: Theme }) {
  const [opened, setOpened] = useState(false)
  const [steps, setSteps] = useState<string[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!opened) return
    let gone = false
    workOf(askKey).then(
      ({ items }) => {
        if (gone) return
        const failed = new Set(items.flatMap(({ data: d }) => (d.type === 'function_call_output' && d.output.startsWith('Error:') ? [d.call_id] : [])))
        setSteps(items.flatMap(({ data: d }) => (d.type === 'function_call' ? (d.name === 'message_bot' && !failed.has(d.call_id) ? [] : [describe(d)]) : d.type === 'web_search_call' ? [t('Search the web')] : [])))
        setError('')
      },
      (e) => gone || setError((e as Error).message),
    )
    return () => {
      gone = true
    }
  }, [askKey, opened, live, upTo])
  const none = live ? t('Nothing yet.') : upTo ? t('{name} answered without using any tools.', { name }) : t('{name} used no tools.', { name })
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: opened }} onPress={() => setOpened(!opened)}>
      <Text style={[styles.step, { color: theme.muted }]} numberOfLines={1}>
        · {t('What {name} did', { name })}{steps?.length ? ` · ${t('{count, plural, one {# step} other {# steps}}', { count: steps.length })}` : ''} <Text style={{ color: theme.faint }}>{opened ? '⌃' : '⌄'}</Text>
      </Text>
      {opened && (error || !steps?.length) && <Text style={[styles.step, styles.inner, { color: theme.faint, borderLeftColor: theme.border }]}>{error || (steps ? none : t('Loading…'))}</Text>}
      {opened && !error && steps?.map((text, i) => <Text key={i} style={[styles.step, styles.inner, { color: theme.muted, borderLeftColor: theme.border }]} numberOfLines={2}>{text}</Text>)}
    </Pressable>
  )
}

/**
 * What waits for the bot in this thread, under what it is doing now: each message is read in its
 * turn, unless it is taken back first or read now, as the bot works. When the bot was
 * stopped, or failed, they are held back until the owner writes or lets them go.
 */
function Waiting({ thread, bot, theme, onError }: { thread: Thread; bot: Bot; theme: Theme; onError: (message: string) => void }) {
  const waiting = useWaiting(thread)
  if (!waiting.length) return null
  const act = (doing: Promise<unknown>) => void doing.catch((e) => onError((e as Error).message))
  return (
    <View style={[styles.waiting, { borderColor: theme.border }]}>
      <View style={styles.waitingHead}>
        <Text style={{ flex: 1, color: theme.faint, fontSize: 13, lineHeight: 18 }}>
          <Text style={[styles.eyebrow, { color: theme.muted }]}>{`${thread.held ? t('Held back') : t('Waiting')}  `}</Text>
          {thread.held
            ? t('{count, plural, one {{name} was stopped, so this waits until you write to it or let it go.} other {{name} was stopped, so these wait until you write to it or let them go.}}', { count: waiting.length, name: bot.name })
            : t('{count, plural, one {{name} reads this when it is done with what it is doing.} other {{name} reads these, one at a time, when it is done with what it is doing.}}', { count: waiting.length, name: bot.name })}
        </Text>
        {thread.held && (
          <Pressable accessibilityRole="button" hitSlop={6} style={[styles.pill, { borderColor: theme.border }]} onPress={() => act(letGo(thread.id))}>
            <Text style={{ color: theme.text, fontSize: 13, fontWeight: '600' }}>{t('Resume')}</Text>
          </Pressable>
        )}
      </View>
      {waiting.map((w) => (
        <View key={w.id} style={[styles.waitingCard, { backgroundColor: theme.bubble }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.eyebrow, { color: theme.faint }]} numberOfLines={1}>{fromWhom(w.message)}{w.message.replyWanted ? ` · ${t('asks for a reply')}` : ''}{w.now ? ` · ${t('next')}` : ''}</Text>
            <Text style={{ color: theme.muted, fontSize: 15, lineHeight: 20 }} numberOfLines={4}>{waitingText(w.message)}</Text>
            {!!w.message.attachments?.length && <Text style={{ color: theme.faint, fontSize: 12 }} numberOfLines={1}>{w.message.attachments.map((a) => a.name).join(', ')}</Text>}
          </View>
          {!w.now && (
            <Pressable accessibilityRole="button" accessibilityHint={t('Has {name} read it now, as it works', { name: bot.name })} hitSlop={6} style={[styles.pill, { borderColor: theme.border }]} onPress={() => act(sendNow(w.id))}>
              <Text style={{ color: theme.text, fontSize: 13 }}>{t('Read now')}</Text>
            </Pressable>
          )}
          {canTakeBack(w.message) && (
            <Pressable accessibilityRole="button" accessibilityLabel={t('Take this message back')} hitSlop={8} style={styles.takeBack} onPress={() => act(takeBack(w.id))}>
              <Glyph name="x" size={15} color={theme.muted} weight={2} />
            </Pressable>
          )}
        </View>
      ))}
    </View>
  )
}

/** The owner's answer to something the bot asked to do: a video on it is fetched from the bot's files. */
function AnsweredRow({ row, theme, scale }: { row: Row & { kind: 'answered' }; theme: Theme; scale: number }) {
  const bot = useContext(Whose)
  return <Answered said={row.said} at={row.at} botId={bot?.id} theme={theme} scale={scale} />
}

/** A video going up to YouTube, from the bot's files. */
function UploadRow({ row, theme, scale }: { row: Row & { kind: 'upload' }; theme: Theme; scale: number }) {
  const bot = useContext(Whose)
  return <UploadCard id={row.id} at={row.at} upload={row.upload} botId={bot?.id ?? ''} theme={theme} scale={scale} />
}

/** Work in an app the bot follows. */
function FollowRow({ row, theme, scale }: { row: Row & { kind: 'follow' }; theme: Theme; scale: number }) {
  const bot = useContext(Whose)
  return <FollowCard at={row.at} follow={row.follow} botId={bot?.id ?? ''} theme={theme} scale={scale} />
}

/** Files the bot showed its owner, on its side of the conversation: its photos and videos as one gallery, anything else as cards under it. */
function Shown({ row }: { row: Row & { kind: 'shown' } }) {
  const show = useContext(ShowText)
  const gallery = row.attachments.filter((f) => inGallery(f.type))
  const others = row.attachments.filter((f) => !inGallery(f.type))
  return (
    <>
      {!!gallery.length && <Gallery threadId={row.threadId} files={gallery} />}
      {!!others.length && <View style={styles.shown}><SentFiles threadId={row.threadId} files={others} show={show} side="start" /></View>}
    </>
  )
}

/** What the bot asked its owner, as the conversation keeps it, with the bot's emoji on the answers. */
function Asked({ row, theme, scale }: { row: Row & { kind: 'asked' }; theme: Theme; scale: number }) {
  const name = useContext(BotName)
  return (
    <View style={!!row.reaction && styles.reacted}>
      <AskedRecord questions={row.questions} replies={row.replies} state={row.state} at={row.at} theme={theme} scale={scale} />
      {!!row.reaction && <BotReaction emoji={row.reaction} name={name} theme={theme} />}
    </View>
  )
}

function ArtifactCard({ row, theme, scale }: { row: Row & { kind: 'artifact' }; theme: Theme; scale: number }) {
  const router = useRouter()
  const { id, title, label } = useArtifactCard(row.card)
  return (
    <Pressable
      accessibilityRole="button"
      style={[styles.reportCard, { padding: 14, gap: 6, backgroundColor: theme.card, borderColor: theme.border }]}
      disabled={!id}
      onPress={() => id && router.push({ pathname: '/artifacts/[id]', params: { id, ...(row.card.draft && { draft: String(row.item) }) } })}
    >
      <Text style={{ color: theme.text, fontSize: 16 * scale, fontWeight: '600' }}>{title}</Text>
      <Text style={{ color: theme.muted, fontSize: 13 * scale }}>{label}</Text>
      {id && <View style={styles.reportOpen}>
        <Text style={{ color: theme.accent, fontSize: 15 * scale, fontWeight: '600' }}>{row.card.draft ? t('Review draft') : t('Open artifact')}</Text>
        <Glyph name="chevron" size={13} color={theme.accent} />
      </View>}
    </Pressable>
  )
}

const Line = memo(function Line({ row, theme, scale }: { row: Row; theme: Theme; scale: number }) {
  if (row.kind === 'user') return <Said row={row as Row & { kind: 'user' }} theme={theme} scale={scale} />
  if (row.kind === 'between') return <Between row={row} theme={theme} scale={scale} />
  if (row.kind === 'runSent') return <RunSentLine row={row} theme={theme} scale={scale} />
  if (row.kind === 'ask') return <AskCard row={row} theme={theme} scale={scale} />
  if (row.kind === 'bot') {
    return (
      <View style={styles.bot}>
        {row.proactive && <ProactiveLine row={row as Row & { kind: 'bot' }} theme={theme} />}
        <Markdown text={row.text} />
        {!!row.proactive?.sources?.length && <Sources sources={row.proactive.sources} theme={theme} />}
        <ReplyFoot id={row.id!} reaction={row.reaction} theme={theme} after={row.proactive?.thing ? <StopFollowing mark={row.proactive} theme={theme} /> : undefined}><CopyReply text={row.text} theme={theme} /></ReplyFoot>
      </View>
    )
  }
  if (row.kind === 'turn') return <Turn row={row} theme={theme} scale={scale} />
  if (row.kind === 'step') return <Text style={[styles.step, { color: theme.muted }]} numberOfLines={2}>{row.text}</Text>
  if (row.kind === 'subagents') return <TurnSubagents spawned={row.spawned} theme={theme} />
  if (row.kind === 'page') return <PageView title={row.title} html={row.html} height={row.height} />
  if (row.kind === 'artifact') return <ArtifactCard row={row} theme={theme} scale={scale} />
  if (row.kind === 'shown') return <Shown row={row} />
  if (row.kind === 'report') return <ReportCard row={row} theme={theme} scale={scale} />
  if (row.kind === 'posted') return <PostedCard row={row} theme={theme} scale={scale} />
  if (row.kind === 'call') return <CallCard row={row} theme={theme} scale={scale} />
  if (row.kind === 'asked') return <Asked row={row} theme={theme} scale={scale} />
  if (row.kind === 'secret') return <SecretCard row={row} theme={theme} scale={scale} />
  if (row.kind === 'offer') return <OfferCard row={row} theme={theme} scale={scale} />
  if (row.kind === 'answered') return <AnsweredRow row={row} theme={theme} scale={scale} />
  if (row.kind === 'upload') return <UploadRow row={row} theme={theme} scale={scale} />
  if (row.kind === 'follow') return <FollowRow row={row} theme={theme} scale={scale} />
  return <Text style={[styles.notice, { color: row.error ? theme.err : theme.faint }]}>{row.text}</Text>
})

/** A conversation, in its bot's own colour when the person has bots in their own colour. */
export default function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const named = id.startsWith('bot:') ? id.slice(4) : ''
  const movedTo = useBotId(named)
  const botId = useStore((s) => (named ? movedTo : s.threads.find((t) => t.id === id)?.botId))
  const bot = useStore((s) => s.bots.find((b) => b.id === botId))
  return (
    <BotColors bot={bot}>
      <Conversation />
    </BotColors>
  )
}

function Conversation() {
  const theme = useTheme()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  // A call under way takes room at the top of the screen, which what stays above the keyboard reckons with.
  const callBarRoom = useCallBarRoom()
  const { id, item } = useLocalSearchParams<{ id: string; item?: string }>()
  // "bot:<bot>" is that bot's conversation, which does not exist until its first message is sent
  // and is another thread after its owner starts fresh. Anything else is a thread, such as a subagent's.
  // An id the bot had before finds it too: its id may change while this is open, or the link be from before.
  const named = id.startsWith('bot:') ? id.slice(4) : ''
  const movedTo = useBotId(named)
  const forBot = named ? movedTo : null
  const thread = useStore((s) => (forBot ? mainThread(s.threads, forBot) : s.threads.find((t) => t.id === id)))
  const bot = useStore((s) => s.bots.find((b) => b.id === (forBot ?? thread?.botId)))
  const items = useStore((s) => (thread ? s.items[thread.id] : undefined))
  const older = useStore((s) => (thread ? !!s.older[thread.id] : false))
  const partial = useStore((s) => (thread ? s.partial[thread.id] : undefined))
  const connected = useStore((s) => s.connected)
  // Back in front after a while (its owner was at the computer, say): reconnecting, then catching up on what was said meanwhile.
  const sync = useSync(thread?.id)
  const threads = useStore((s) => s.threads)
  const calls = useStore((s) => s.calls)
  const calling = useCalling()
  /** This phone is on a call with this bot. */
  const onCall = calling.phase !== 'off' && calling.botId === bot?.id
  const automation = useStore((s) => (thread?.automationId ? s.automations.find((a) => a.id === thread.automationId) : undefined))
  const channelName = useStore((s) => (thread?.channelId ? s.channels.find((c) => c.id === thread.channelId)?.name : undefined))
  const scale = useTextScale()
  // Lines take the theme and the text size as props, and the list draws them again only when its data or
  // this changes: without the theme, a switch to light or dark left them in the old colours.
  const look = useMemo(() => ({ theme, scale }), [theme, scale])
  // What is written here stays until it is sent, also when this is left, or the app closed. A bot's conversation is
  // one place to write, whichever thread it is by now and whatever it was opened by.
  const home = forBot ? botPlace(forBot) : thread && mainThread(threads, thread.botId)?.id === thread.id ? botPlace(thread.botId) : id
  // What was sent from here and is not on the computer yet. One of them can be changed: meanwhile the composer
  // is that message's, and what else was being written here is back after it.
  const notSent = useOutbox(home)
  const changing = notSent.some((s) => s.changing)
  const place = changing ? changePlace(home) : home
  const { text } = useWriting(place)
  const setText = (text: string) => write(place, { text })
  const [error, setError] = useState('')
  const list = useRef<LegendListRef>(null)
  /** In its place while nothing of the conversation is here yet but what is not sent. */
  const early = useRef<ScrollViewInstance>(null)
  const toEnd = () => void (list.current ?? early.current)?.scrollToEnd({ animated: true })
  const input = useRef<TextInputInstance>(null)
  const keyboard = useKeyboardUp()
  // What the bot asked, to answer on the card at the chat's end; the composer writes an answer of one's own to it.
  const asking = useAsking(thread, connected, setError)
  const writing = asking.writing ? asking.answering : null
  /** The reader is far from the end, where the card is. */
  const [away, setAway] = useState(false)

  useEffect(() => {
    // Shows what is kept of the chat at once, then brings it up to date; again when the connection comes back.
    if (thread) openThread(thread.id).then(() => setError(''), (e) => setError(e.message))
  }, [thread?.id, connected])
  // A subagent or run older than what the list holds is fetched, which puts it in the list.
  useEffect(() => {
    if (!forBot && !thread && connected) loadThread(id).catch((e) => setError(e.message))
  }, [id, !!thread, connected])
  // A conversation in front of its owner is read: the server is told, so the bot's mark goes on every
  // device. What the bot says while they look at it is read as it comes.
  const inFront = useInFront()
  const { noModel, gone } = useModelStanding(bot, thread, inFront)
  /** There is no model to answer, or this bot's is gone: nothing is sent, and what to do is said instead. */
  const stuck = noModel || !!gone
  // Not before what the bot last said is among what is shown: a conversation just opened is still being fetched.
  const fetched = !!thread && (items?.at(-1)?.id ?? 0) >= (thread.told ?? 0)
  const reading = !!thread && connected && inFront && fetched && unread(thread)
  useEffect(() => {
    if (reading && thread) void markRead(thread)
  }, [reading, thread?.id, thread?.told, thread?.flag?.at])

  // Earlier messages are fetched a page at a time as the reader nears the top; the list keeps what
  // was on screen in its place while they are put in above.
  const [fetchingOlder, setFetchingOlder] = useState(false)
  const fetching = useRef(false)
  const showOlder = () => {
    if (!thread || !older || fetching.current) return
    fetching.current = true
    setFetchingOlder(true)
    loadOlder(thread.id)
      .catch((e) => setError(e.message))
      .finally(() => ((fetching.current = false), setFetchingOlder(false)))
  }

  // Whether the bot is at work decides what a card it asked a secret with shows: a field while it waits, and what became of it after.
  const atWork = thread?.status === 'running'
  const shown = useMemo(() => rows(items ?? [], atWork, asking.questions), [items, atWork, asking.questions])
  // Where the owner's emoji on a reply goes, and whether they can put one there: in the bot's own conversation, on a server that keeps them.
  const reactable = useStore((s) => canReact(thread, s.about))
  const reacting = useMemo(() => ({ threadId: thread?.id ?? '', can: reactable }), [thread?.id, reactable])
  // Another conversation starts with none of its cards seen.
  const wordsSeen = useMemo<Seen>(() => new Map(), [thread?.id])

  // Opened for one message (the other end of a message between bots, or what a bot keeps an eye on comes from): it is
  // brought into view once it is there. One further back than what is held is fetched first, everything back to it.
  const sought = useRef(item)
  /** The same, for what shows it: a turn's line it is behind opens. */
  const [aim, setAim] = useState(item ? { id: item } : undefined)
  const soughtAt = useRef<Place>({ line: null, piece: null }).current
  /** How much of the top of the conversation is under the bar. */
  const covered = useRef(0)
  const fetchedBack = useRef(false)
  /** Tries at fetching back to it, counted afresh whenever the oldest message held changes (a page came in). */
  const tried = useRef({ first: 0, n: 0 })
  const [tries, setTries] = useState(0)
  const latest = useRef(shown)
  latest.current = shown
  /** Brings the list to a message, or says that it is not here. One behind a turn's line is somewhere in it, which is known once the line is drawn, open. */
  const bringTo = (key: string, animated: boolean) => {
    const find = () => latest.current.findIndex((row) => shows(row, key))
    const at = find()
    if (at < 0) return false
    const inLine = latest.current[at].kind === 'turn'
    const brought = list.current?.scrollToIndex({ index: at, animated: animated && !inLine, viewPosition: inLine ? 0 : 0.3 })
    if (inLine) {
      void brought?.then(() =>
        setTimeout(() => {
          const { line, piece } = soughtAt
          if (line) piece?.measureLayout(line, (_x, y, _width, height) => void list.current?.scrollIndexIntoView({ index: find(), itemOffset: y, itemLength: height, viewportMargin: { start: covered.current + 12, end: 12 }, animated: false }))
        }, 150),
      )
    }
    return true
  }
  useEffect(() => {
    const key = sought.current
    if (!key) return
    if (!shown.some((row) => shows(row, key))) {
      const first = items?.[0]?.id ?? 0
      if (tried.current.first !== first) tried.current = { first, n: 0 }
      if (thread && older && items?.length && !fetchedBack.current && tried.current.n < 3 && /^\d+$/.test(key)) {
        fetchedBack.current = true
        tried.current.n++
        // Nothing put in front (dropped because what was held was replaced meanwhile, or another page was on its
        // way): tried again in a moment, against what is held then; a few times, and afresh once a page comes in.
        const again = () => ((fetchedBack.current = false), setTimeout(() => setTries((n) => n + 1), 500))
        loadOlder(thread.id, Number(key)).then(
          (got) => void (got || again()),
          (e) => (setError(e.message), again()),
        )
      }
      return
    }
    sought.current = undefined
    // After the list has laid itself out at its end. Not called off when the rows change meanwhile (what
    // was said while away arriving): the row is found again where it then is.
    setTimeout(() => bringTo(key, false), 350)
  }, [shown, older, thread?.id, tries])

  // A proactive update names the message it goes back to: that one is brought into view, fetched first when it is further back than what is held.
  const held = useRef({ shown, older })
  held.current = { shown, older }
  const goTo = useMemo(
    () => (itemId: number) => {
      setAim({ id: String(itemId) })
      if (bringTo(String(itemId), true)) return
      if (!thread || !held.current.older) return
      sought.current = String(itemId)
      loadOlder(thread.id, itemId).catch((e) => setError(e.message))
    },
    [thread?.id],
  )

  const otherEnd = useMemo(
    () => (row: Row & { kind: 'between' }) => {
      if (!row.messageKey) return
      const go = (botId: string, threadId?: string, itemId?: number) => {
        // A bot's own conversation is opened as that, so that it stays the one the bot goes on in.
        const own = !threadId || mainThread(threads, botId)?.id === threadId
        router.push({ pathname: '/chat/[id]', params: { id: own ? `bot:${botId}` : threadId!, ...(itemId ? { item: String(itemId) } : {}) } })
      }
      bothEnds(row.messageKey).then(
        (ends) => {
          const other = row.to ? ends.received : ends.sent
          // Not read yet: it waits at the foot of the other bot's conversation.
          if (other) go(other.botId, other.threadId, other.itemId)
          else if (row.to) go(row.to.id)
          else setError(t('The bot that sent this is gone, and its conversation with it.'))
        },
        (e) => setError((e as Error).message),
      )
    },
    [threads],
  )
  const openOrigin = useMemo(
    () => ({ bot, threadId, itemId }: Origin) => {
      if (!threadId) return
      if (threadId === thread?.id && itemId) return goTo(itemId)
      // A bot's own conversation is opened as that; it may have another id by now, which its thread says.
      const at = threads.find((t) => t.id === threadId)?.botId ?? bot.id
      router.push({ pathname: '/chat/[id]', params: { id: mainThread(threads, at)?.id === threadId ? `bot:${at}` : threadId, ...(itemId ? { item: String(itemId) } : {}) } })
    },
    [threads, thread?.id, goTo],
  )
  const running = thread?.status === 'running'
  // The subagents and runs at work beneath it, or done and not taken in yet; a turn's line waits until its own are out of here.
  const tray = thread ? trayOf(threads, thread) : []
  const trayKey = tray.map((t) => t.id).join()
  const inTray = useMemo(() => new Set(trayKey ? trayKey.split(',') : []), [trayKey])
  const openRun = useMemo(() => (runId: string) => router.push({ pathname: '/chat/[id]', params: { id: runId } }), [router])

  // A reply's link to one of the bot's files: a page opens as one, Markdown and other text are shown as they are.
  const [file, setFile] = useState<{ path: string; content: string } | null>(null)
  const openFile = (path: string) => {
    if (!bot) return
    api<{ content: string; binary: boolean }>('GET', `/api/bots/${bot.id}/file?path=${encodeURIComponent(path)}`).then(
      (found) => (found.binary ? router.push({ pathname: '/workspace/[botId]/file', params: { botId: bot.id, path } }) : setFile({ path, content: found.content })),
      (e) => Alert.alert(path, (e as Error).message),
    )
  }
  const showText = useMemo(() => (name: string, content: string) => setFile({ path: name, content }), [])
  const fileName = file?.path.split('/').pop() ?? ''
  const parent = thread?.parentId ? threads.find((t) => t.id === thread.parentId) : undefined

  // Files to send with the message, each on its way to the server from when it is picked. Kept with what is written.
  const files = usePending(place)
  // Sending is for any time: what cannot go yet is kept, and goes later. Only while it is known that nothing could
  // answer is there no sending, as what to do about that is said here.
  const unanswered = connected && stuck && !changing
  const canSend = !unanswered && (!!text.trim() || goingWith(files).length > 0)

  // Speaking instead of typing: the words go into the draft as they are heard, where the cursor was.
  const selection = useRef({ start: 0, end: 0 })
  /** A message taken back to change is typed in at once; not after it was spoken to, when the field comes back. */
  const typing = useRef(false)
  const dictating = useSpeaking({
    write: (draft, cursor) => (setText(draft), (selection.current = { start: cursor, end: cursor })),
    send: (draft) => send(draft),
  })
  const { speaking } = dictating
  // On a call the microphone is the call's. An answer to a question is typed.
  const canDictate = !!listener && !speaking && calling.phase === 'off' && !writing
  // A bot is called from its own conversation. The microphone is the call's from then on.
  const callBot = () => {
    if (!bot) return
    Keyboard.dismiss()
    if (speaking) dictating.cancel()
    void startCall(bot.id, { calls, calling, show: () => router.push('/call') })
  }
  const startDictating = () => {
    Keyboard.dismiss()
    typing.current = false
    const { start, end } = selection.current
    // That it was used, which the server cannot tell: only the words ever reach it, as a message like any other.
    note({ event: 'dictation started' })
    dictating.start(text, Math.min(start, text.length), Math.min(end, text.length))
  }
  // Opened from a widget, to write or to say something: once the screen has come in, the keyboard is up, or it listens.
  const asked = useAsked(forBot ? bot?.id : undefined)
  const begin = useRef(() => {})
  begin.current = () => {
    if (asked?.how === 'speak' && canDictate) startDictating()
    else if (!speaking) input.current?.focus()
  }
  useEffect(() => {
    if (!asked || !inFront) return
    const soon = setTimeout(() => (begin.current(), doneAsking(asked)), 450)
    return () => {
      clearTimeout(soon)
      // Left before that: not when one comes back, either.
      doneAsking(asked)
    }
  }, [asked, inFront])

  // A photo is taken over the lower half of the chat, in the composer's place.
  const addPicked = (picked: Picked[]) => bot && addFiles(place, bot.id, picked)
  const camera = useChatCamera(addPicked, () => input.current?.focus())
  /** What leads away from the composer stops a dictation first, with what was said kept in the draft. */
  const settled = (then: () => void) => () => {
    if (speaking) dictating.stop()
    then()
  }

  const send = (draft = text) => {
    const going = goingWith(writingAt(place).files)
    if (!bot || unanswered || !(draft.trim() || going.length)) return
    setError('')
    const message = { text: draft.trim(), files: going }
    // Kept on the phone first, and only then out of the composer: nothing can come between that loses it.
    if (changing) return saveChange(home, message)
    keepToSend(home, bot.name, { ...message, seen: seenOf(thread) })
    wroteTo(bot)
    // Emptied in the field as well: on the iPhone it otherwise stays as tall as the message was.
    input.current?.clear()
    setText('')
    sent(place, going.map((f) => f.id))
    setTimeout(toEnd, 50)
  }
  /** Takes one that is not sent back into the composer. */
  const change = (messageId: string) => {
    const begin = () => {
      typing.current = true
      beginChange(home, messageId)
    }
    // The last words are still being written down, and belong to what is being written now.
    if (speaking) dictating.stop(begin)
    else begin()
  }
  /** Leaves it as it was, and what is being said with it. */
  const leaveChange = () => {
    if (speaking) dictating.cancel()
    endChange(home)
  }
  // Left in the middle of changing one: it is as it was.
  useEffect(() => () => endChange(home), [home])

  /** With nothing to send yet; while it listens, what is being said is what there is to send. */
  const unsendable = dictating.sending || unanswered || (!speaking && !canSend)

  // The bot's card: calling it, its browser, starting fresh, its settings and its pages.
  // Dictation stops, with what was said kept in the draft: the card can start a call, which needs the microphone.
  const openCard = () => {
    if (!bot) return
    Keyboard.dismiss()
    if (speaking) dictating.stop()
    router.push({ pathname: '/bot/[botId]', params: { botId: bot.id } })
  }

  // A bot's own conversation runs under the bar and the name, which float over it (src/BotTop.tsx):
  // where the bar ends, and how far down the top of the conversation is kept clear for them both.
  const bar = useHeaderHeight()
  const [nameRoom, setNameRoom] = useState(NAME_ROOM)
  const clear = forBot ? bar + nameRoom : 0
  covered.current = clear

  // An answer of one's own, sent from the composer: on to the next question, the keyboard down to show its options; after the last, the answers go.
  const answerOn = () => {
    if (!writing) return
    const to = asking.questions[writing.at + 1]
    if (!to || to.options.length) Keyboard.dismiss()
    asking.next()
  }

  // The line of the turn under way says what the bot is doing while it is the last thing here; with anything after it, that is said at the end.
  const doing = (thread && items && waitingFor(items, threads, thread)) ?? ''
  const last = shown.at(-1)
  const said = last?.kind === 'turn' && !!last.line.live
  /** Nothing was said here yet: the bot stands in the middle of the screen. */
  const nothingYet = bot && (!thread || items?.length === 0) && !notSent.length

  const tail = (
    <View style={{ paddingBottom: 12 }}>
      {!!partial?.text && <View style={styles.bot}><Markdown text={partial.text} live /></View>}
      {running && !partial?.text && !said && <View style={styles.working}>{bot ? <Bobbing><BotHead bot={bot} size={24} sign={false} /></Bobbing> : <ActivityIndicator size="small" color={theme.muted} />}<Text style={{ color: theme.muted, fontSize: 14 }}>{doing || t('Working')}</Text></View>}
      {thread && bot && <Waiting thread={thread} bot={bot} theme={theme} onError={setError} />}
      {/* What the bot asked, to answer by choosing: after what the bot is saying and what waits for it: the last thing in the chat until it is answered, written to, or cleared. */}
      {bot && thread && <Questions bot={bot} thread={thread} asking={asking} connected={connected} onError={setError} writeOwn={() => input.current?.focus()} />}
      <KeptMessages place={home} list={notSent} name={bot?.name ?? ''} change={bot && change} />
      {!!error && <Text accessibilityRole="alert" style={[styles.notice, { color: theme.err }]}>{error}</Text>}
    </View>
  )

  return (
    // Its offset is where the screen starts: under the bar, unless the bar is see-through. On Android the whole app ends above the keyboard (app/_layout.tsx).
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={ANDROID ? undefined : 'padding'} keyboardVerticalOffset={forBot ? 0 : insets.top + BAR + callBarRoom}>
      {/* A bot's conversation has the bot at the top, as Messages has the person you write to, and one button a side
          (src/BotTop.tsx). A subagent's thread says whose it is beside the back button, as on the computer. */}
      {forBot ? (
        // The title is still the name, for the menu of the back button on the screens over this one. The bar
        // is see-through, on TopFade rather than iOS's own blur, which would stop at the bar and leave the name out.
        <Stack.Screen
          options={{
            title: bot?.name ?? '',
            headerTitle: () => (bot ? <BarHead bot={bot} working={running} onPress={openCard} /> : null),
            // Android puts a title beside the back button unless told otherwise.
            headerTitleAlign: 'center',
            headerTransparent: true,
            headerStyle: { backgroundColor: 'transparent' },
            scrollEdgeEffects: { top: 'hidden' },
          }}
        />
      ) : (
        <ScreenTitle title={thread?.title ?? ''} subtitle={thread?.kind === 'channel' ? t('{name} · In #{channel}', { name: bot?.name ?? '', channel: channelName ?? thread.channelId ?? '' }) : bot?.name} buttons={1} />
      )}
      {/* Each button has its word as well as its icon: iOS shows the word if it ever has to fold the button into a menu of its own. */}
      {bot && (canCall || !forBot) && (
        <Toolbar placement="right">
          {forBot ? (
            <Toolbar.Button icon={onCall ? 'phone.fill' : 'phone'} accessibilityLabel={onCall ? t('Show the call with {name}', { name: bot.name }) : t('Call {name}', { name: bot.name })} onPress={callBot}>
              {onCall ? t('Show the call') : t('Call')}
            </Toolbar.Button>
          ) : (
            <Toolbar.Button icon="globe" accessibilityLabel={t('{name}’s browser', { name: bot.name })} onPress={() => router.push({ pathname: '/browser/[botId]', params: { botId: bot.id, threadId: thread?.id ?? '' } })}>
              {t('Browser')}
            </Toolbar.Button>
          )}
        </Toolbar>
      )}
      <View style={{ flex: 1 }}>
      {nothingYet ? (
        // It scrolls where there is not the room for what to install, as on a small phone with the keyboard up.
        <ScrollView contentContainerStyle={[styles.nothingYet, { paddingTop: clear }]} alwaysBounceVertical={false} keyboardShouldPersistTaps="handled">
          {/* The bot makes way for what to install while the keyboard is up: its face and name are in the bar too. */}
          {!(stuck && keyboard) && (
            <>
              <Mascot look={bot.look} emoji={bot.emoji} size={130} live />
              <Text style={{ color: theme.text, fontSize: 20, fontWeight: '600' }}>{bot.name}</Text>
              {bot.choosingLook && <Text style={{ color: theme.faint, fontSize: 14 }}>{t('Choosing its look…')}</Text>}
            </>
          )}
          {stuck && <NoModel bot={bot} gone={gone} middle />}
        </ScrollView>
      ) : !items ? (
        // What was written to it before any of it was here, as in a conversation that has not begun, is there all the same.
        notSent.length ? (
          // Under the line that says the computer cannot be reached, which floats there.
          <ScrollView ref={early} {...camera.behind} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: clear + (connected ? 12 : 44) }} keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled">
            {!!thread && (connected ? <View style={styles.older}><ActivityIndicator size="small" color={theme.muted} /></View> : <NotHere />)}
            {tail}
          </ScrollView>
        ) : (
          <View style={styles.empty}>{connected ? <ActivityIndicator color={theme.muted} /> : <NotHere />}</View>
        )
      ) : (
        <FileLinks.Provider value={openFile}>
        <ShowText.Provider value={showText}>
        <OpenOtherEnd.Provider value={otherEnd}>
        <OpenOrigin.Provider value={openOrigin}>
        <OpenRun.Provider value={openRun}>
        <InTray.Provider value={inTray}>
        <BotName.Provider value={bot?.name ?? t('the bot')}>
        <Whose.Provider value={bot}>
        <GoTo.Provider value={goTo}>
        <Reacting.Provider value={reacting}>
        <WordsSeen.Provider value={wordsSeen}>
        <Sought.Provider value={aim}>
        <SoughtAt.Provider value={soughtAt}>
        <Doing.Provider value={doing}>
        <LegendList
          ref={list}
          {...camera.behind}
          data={shown}
          keyExtractor={(row) => row.key}
          renderItem={({ item }) => <Line row={item} theme={theme} scale={scale} />}
          extraData={look}
          estimatedItemSize={64}
          // Lines differ too much (pages, tables, a word or two) to be drawn into one another's places.
          recycleItems={false}
          // Opens at the newest line, and stays there as the reply is written, the keyboard comes up or
          // more arrives, until the reader scrolls away from it.
          initialScrollAtEnd
          maintainScrollAtEnd
          maintainVisibleContentPosition={{ data: true }}
          onStartReached={showOlder}
          ListHeaderComponent={
            older ? (
              <View style={styles.older}>{fetchingOlder ? <ActivityIndicator size="small" color={theme.muted} /> : <Pressable accessibilityRole="button" hitSlop={8} onPress={showOlder}><Text style={{ color: theme.faint, fontSize: 13 }}>{t('Show earlier messages')}</Text></Pressable>}</View>
            ) : // A run leads back to its automation, as on the computer.
            automation ? (
              <Pressable accessibilityRole="link" hitSlop={6} onPress={() => router.push({ pathname: '/automations/[id]', params: { id: automation.id } })}>
                <Text style={[styles.notice, { color: theme.faint }]}>{richText('A run of the automation <u>{title}</u>', { title: automation.title, u: (s) => <Text style={{ color: theme.text, textDecorationLine: 'underline' }}>{s}</Text> })}</Text>
              </Pressable>
            ) : // Work its owner asked of it in a channel leads back to the channel.
            thread?.kind === 'channel' && thread.channelId ? (
              <Pressable accessibilityRole="link" hitSlop={6} onPress={() => router.push({ pathname: '/channel/[id]', params: { id: thread.channelId! } })}>
                <Text style={[styles.notice, { color: theme.faint }]}>{richText('What you asked in <u>#{channel}</u>. Its last message is posted there.', { channel: channelName ?? thread.channelId, u: (s) => <Text style={{ color: theme.text, textDecorationLine: 'underline' }}>{s}</Text> })}</Text>
              </Pressable>
            ) : parent ? <Text style={[styles.notice, { color: theme.faint }]}>{thread?.kind === 'automation' ? t('A run of an automation') : parent.parentId ? t('A subagent of “{title}”', { title: parent.title }) : t('A subagent of this bot’s conversation')}</Text> : undefined
          }
          ListFooterComponent={tail}
          onScroll={(e) => {
            const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent
            const far = contentSize.height - contentOffset.y - layoutMeasurement.height > 200
            if (far !== away) setAway(far)
          }}
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: clear + 12 }}
          scrollIndicatorInsets={{ top: clear }}
          keyboardDismissMode="interactive"
          // With the keyboard up for an answer of one's own, a tap on the card counts the first time.
          keyboardShouldPersistTaps="handled"
        />
        </Doing.Provider>
        </SoughtAt.Provider>
        </Sought.Provider>
        </WordsSeen.Provider>
        </Reacting.Provider>
        </GoTo.Provider>
        </Whose.Provider>
        </BotName.Provider>
        </InTray.Provider>
        </OpenRun.Provider>
        </OpenOrigin.Provider>
        </OpenOtherEnd.Provider>
        </ShowText.Provider>
        </FileLinks.Provider>
      )}
      {forBot && <TopFade bar={bar} clear={clear} />}
      {forBot && bot && <NamePill name={bot.name} top={bar} onHeight={setNameRoom} onPress={openCard} />}
      {/* What floats at the top of the chat (the word on syncing, the bot's browser) floats under the name. */}
      <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { top: clear }]}>
        <SyncNote sync={sync} floating />
        {/* The card with what the bot asked is in the chat: a way back to it, from further up. */}
        {bot && asking.answering && away && (
          <Pressable accessibilityRole="button" style={[styles.toQuestions, { backgroundColor: theme.card, borderColor: theme.runText }]} onPress={toEnd}>
            <Glyph name="down" size={14} color={theme.runText} weight={2.4} />
            <Text style={{ color: theme.text, fontSize: 14, fontWeight: '600' }} numberOfLines={1}>
              {asking.questions.length > 1 ? t('Answer {name} · {count} questions', { name: bot.name, count: asking.questions.length }) : t('Answer {name}', { name: bot.name })}
            </Text>
          </Pressable>
        )}
        {/* The bot's browser, small, while one of its threads browses: under the word on syncing, while it shows. */}
        {bot && (
          <BrowserPip
            botId={bot.id}
            top={sync ? PILL_ROOM + 8 : undefined}
            open={(threadId, take) => router.push({ pathname: '/browser/[botId]', params: { botId: bot.id, threadId, ...(take ? { take: '1' } : {}) } })}
          />
        )}
      </View>
      </View>
      {file && /\.html?$/i.test(file.path) && <PageSheet title={fileName} html={file.content} close={() => setFile(null)} />}
      {file && !/\.html?$/i.test(file.path) && (
        <Sheet title={fileName} visible close={() => setFile(null)}>
          <ScrollView contentContainerStyle={{ padding: 16 }}>
            {/\.(md|markdown)$/i.test(file.path) ? <Markdown text={file.content} /> : <Text selectable style={{ color: theme.text, fontFamily: MONO, fontSize: 13, lineHeight: 19 }}>{file.content}</Text>}
          </ScrollView>
        </Sheet>
      )}
      {/* A card with the message on top and, under it, what the bot runs on and the send button. Above the keyboard it sits close to it. */}
      <View style={[styles.dock, { paddingBottom: keyboard ? 8 : Math.max(insets.bottom, 10) }, camera.up && { display: 'none' }]}>
        {/* Only what the bot said it cannot go on without, when it asked nothing to choose from. It stays until its owner writes, or clears it here. */}
        {/* What the bot waits for the owner's yes to: one card at a time, until nothing waits. */}
        {bot && thread && openApprovals(thread).length > 0 && <Approvals bot={bot} thread={thread} connected={connected} keyboard={keyboard} onError={setError} />}
        {bot && thread?.flag?.kind === 'answer' && !thread.flag.approval && !thread.parentId && !thread.archivedAt && !openQuestions(thread).length && (
          <View style={[styles.needsYou, { backgroundColor: theme.runTint }]}>
            <Text style={{ flex: 1, color: theme.text, fontSize: 13.5 * scale, lineHeight: 18 * scale }}>
              {richText('<b>{name} needs you: </b>{reason}', { name: bot.name, reason: thread.flag.reason, b: (s) => <Text style={{ fontWeight: '600' }}>{s}</Text> })}
            </Text>
            <Pressable accessibilityRole="button" accessibilityLabel={t('Clear this without answering')} hitSlop={6} style={[styles.pill, { borderColor: theme.border }]} onPress={() => clearFlag(thread.id).catch((e) => setError(e.message))}>
              <Text style={{ color: theme.text, fontSize: 13, fontWeight: '500' }}>{t('Clear')}</Text>
            </Pressable>
          </View>
        )}
        {/* The subagents at work beneath it, or done and not taken in yet. */}
        <SubagentTray list={tray} theme={theme} scale={scale} keyboard={keyboard} open={openRun} onError={setError} />
        {/* With nothing said yet, this is in the middle of the screen instead. */}
        {stuck && !nothingYet && <NoModel bot={bot} gone={gone} keyboard={keyboard} />}
        <View style={[styles.composer, { backgroundColor: theme.raised, borderColor: writing ? theme.runText : theme.border }]}>
          {/* The files of the message being written wait, out of sight: an answer goes without them. */}
          {changing && !writing && <ChangingHead leave={leaveChange} />}
          {!writing && <Tray files={files} remove={(file) => removeFile(place, file)} />}
          {!writing && bot && <NotGoing place={place} botId={bot.id} files={files} />}
          <WritingAnswer asking={asking} theme={theme} />
          {/* Pictures pasted (a screenshot, a photo copied in Photos) go with the message; an answer goes without them. */}
          {/* While it listens, the words are the microphone's to write, and the field is not there to type in. */}
          {speaking ? <SpokenWords text={text} dictating={dictating} /> : (
          <TextInputWrapper onPaste={(pasted) => pasted.type === 'images' && bot && !writing && pasteFiles(MAX - files.length, pasted.uris, addPicked)}>
          <TextInput
            // Another field for a message that is changed: one that is given other words is not made as high as they need.
            key={changing ? 'changing' : 'message'}
            autoFocus={changing && typing.current}
            ref={input}
            accessibilityLabel={writing ? t('Your own answer…') : t('Message')}
            style={[styles.input, { color: theme.text }, writing && { paddingTop: 8 }]}
            value={writing ? writing.reply.written : text}
            onChangeText={writing ? writing.write : setText}
            onSelectionChange={(e) => (selection.current = e.nativeEvent.selection)}
            placeholder={writing ? t('Your own answer…') : !connected ? (bot && thread?.kind !== 'subagent' ? t('Offline. You can still write to {name}.', { name: bot.name }) : t('Offline. You can still write here.')) : noModel ? t('Connect a model to start chatting.') : gone && bot ? goneWords(gone, bot.name).title : thread?.kind === 'subagent' ? t('Message this subagent') : bot ? t('Message {name}', { name: bot.name }) : t('Message')}
            placeholderTextColor={theme.faint}
            multiline
          />
          </TextInputWrapper>
          )}
          {speaking && <ListeningRow dictating={dictating} />}
          <View style={styles.bar}>
                {bot && !writing && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('Add photos and files')}
                    hitSlop={6}
                    style={({ pressed }) => [styles.attach, { borderColor: theme.border }, pressed && { backgroundColor: theme.bubble }]}
                    onPress={settled(() => chooseFiles(MAX - files.length, addPicked, camera.open))}
                  >
                    <Glyph name="plus" size={18} color={theme.text} weight={2} />
                  </Pressable>
                )}
                <View style={{ flex: 1 }} />
                {bot && <ModelChip bot={bot} onPress={settled(() => (Keyboard.dismiss(), router.push({ pathname: '/model/[botId]', params: { botId: bot.id } })))} />}
                {bot && (canDictate || speaking) && <MicButton dictating={dictating} start={startDictating} />}
                {/* One button that stops at a time: the bot's is back once the dictation is over. */}
                {running && !speaking && (
                  <Pressable accessibilityRole="button" accessibilityLabel={t('Stop')} style={[styles.send, { backgroundColor: theme.bubble }]} onPress={() => api('POST', `/api/threads/${thread!.id}/stop`).catch((e) => setError(e.message))}>
                    <View style={{ width: 12, height: 12, borderRadius: 2.5, backgroundColor: theme.text }} />
                  </Pressable>
                )}
                {/* An answer of one's own goes on to the next question, or, after the last, with the others. */}
                {writing ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={!writing.last ? t('Next') : asking.questions.length > 1 ? t('Send answers') : t('Send answer')}
                    disabled={!connected || asking.sending || (!writing.reply.written.trim() && !(writing.last && writing.ready))}
                    style={[styles.send, { backgroundColor: theme.primary, opacity: !connected || asking.sending || (!writing.reply.written.trim() && !(writing.last && writing.ready)) ? 0.35 : 1 }]}
                    onPress={answerOn}
                  >
                    <Glyph name="up" size={19} color={theme.onPrimary} weight={2.4} />
                  </Pressable>
                ) : /* What is sent while the bot works waits its turn, so there is something to send then too. */ (!running || speaking || canSend) && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={unanswered ? t('Send, once a model is connected') : t('Send')}
                    accessibilityState={{ disabled: unsendable, busy: dictating.sending }}
                    disabled={unsendable}
                    style={[styles.send, { backgroundColor: theme.primary, opacity: unsendable && !dictating.sending ? 0.35 : 1 }]}
                    // While it listens, sending finishes that first, and sends once the last words are in.
                    onPress={() => (speaking ? dictating.finishAndSend() : send())}
                  >
                    {dictating.sending ? <ActivityIndicator size="small" color={theme.onPrimary} /> : <Glyph name="up" size={19} color={theme.onPrimary} weight={2.4} />}
                  </Pressable>
                )}
          </View>
        </View>
      </View>
      {camera.view}
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  nothingYet: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  notHere: { fontSize: 14, lineHeight: 20, textAlign: 'center', paddingHorizontal: 32, paddingVertical: 14 },
  older: { alignItems: 'center', justifyContent: 'center', minHeight: 32 },
  said: { alignSelf: 'flex-end', alignItems: 'flex-end', maxWidth: '86%', marginVertical: 6, gap: 6 },
  user: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 18 },
  late: { fontSize: 12.5, marginTop: -2 },
  bot: { marginVertical: 4 },
  shown: { alignSelf: 'flex-start', maxWidth: '86%', marginVertical: 4 },
  copy: { paddingVertical: 2 },
  proactiveLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 6, marginBottom: 2 },
  sources: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: -2, marginBottom: 8 },
  source: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 26, paddingHorizontal: 9, borderRadius: 13, borderWidth: StyleSheet.hairlineWidth, maxWidth: '100%' },
  reacted: { marginBottom: 12 },
  step: { fontSize: 13.5, paddingVertical: 3 },
  // How a bot got to its answer: a line over it, and what is behind it.
  turn: { marginVertical: 2 },
  turnHead: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 32 },
  turnLive: { flexShrink: 1 },
  turnBody: { marginLeft: 7, marginBottom: 8, paddingLeft: 14, borderLeftWidth: StyleSheet.hairlineWidth },
  turnSaid: { paddingTop: 4, marginBottom: -6 },
  inner: { marginLeft: 4, paddingLeft: 10, borderLeftWidth: StyleSheet.hairlineWidth },
  notice: { fontSize: 13, lineHeight: 18, paddingVertical: 6 },
  report: { marginTop: 12, marginBottom: 6, paddingHorizontal: 14, paddingTop: 9, paddingBottom: 11, borderWidth: StyleSheet.hairlineWidth, borderRadius: 16 },
  reportHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  reportFold: { flex: 1, gap: 3 },
  reportKind: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  reportOpen: { flexDirection: 'row', alignItems: 'center', gap: 1 },
  reportBody: { marginTop: 10, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth },
  // What a subagent or a run of an automation reports: a card like a notification (ReportCard).
  reportCard: { marginTop: 12, marginBottom: 6, borderWidth: StyleSheet.hairlineWidth, borderRadius: 16 },
  rcRow: { flexDirection: 'row', alignItems: 'center', paddingRight: 10 },
  rcFold: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 12, paddingVertical: 11 },
  rcMain: { flex: 1, minWidth: 0 },
  rcTop: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  rcLine: { flexDirection: 'row' },
  rcGo: { paddingLeft: 8, paddingVertical: 6 },
  rcTile: { width: RC_TILE, height: RC_TILE, borderRadius: RC_TILE * 0.26, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  rcDay: { justifyContent: 'flex-start', paddingTop: 4 },
  rcMonth: { fontSize: 9, lineHeight: 11, fontWeight: '700', letterSpacing: 0.5, textTransform: 'uppercase' },
  rcDate: { fontSize: 16, lineHeight: 19, fontWeight: '600' },
  rcBadge: { position: 'absolute', right: -5, bottom: -5, width: 19, height: 19, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  rcBody: { paddingHorizontal: 14, paddingBottom: 12 },
  rcSettings: { flexDirection: 'row', alignItems: 'center', gap: 2, alignSelf: 'flex-start', marginTop: 8 },
  callLines: { gap: 10 },
  secret: { gap: 6 },
  secretInput: { height: 44, marginTop: 4, paddingHorizontal: 12, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, fontSize: 16 },
  secretButtons: { flexDirection: 'row', gap: 8, marginTop: 2 },
  offerHead: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  offerWhy: { paddingLeft: 9, borderLeftWidth: 2 },
  offerEnded: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  onCall: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  working: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  ownWords: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, gap: 2 },
  card: { marginVertical: 6, borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, overflow: 'hidden' },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingLeft: 12, paddingRight: 10, paddingVertical: 9, borderBottomWidth: StyleSheet.hairlineWidth },
  cardQuestion: { paddingHorizontal: 14, paddingVertical: 10, gap: 2, borderBottomWidth: StyleSheet.hairlineWidth },
  cardBody: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 12, gap: 10 },
  cardOrigin: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 14, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  runSent: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  cardFold: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 9 },
  cardFoot: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 38, paddingLeft: 14, paddingRight: 12, borderTopWidth: StyleSheet.hairlineWidth },
  /** The last paragraph's own space under it: the card's edge gives enough. */
  mdEnd: { marginBottom: -10 },
  cutWords: { position: 'absolute', top: 0, left: 0, right: 0 },
  postedLinks: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 22, paddingHorizontal: 8, borderRadius: 11 },
  chipSpin: { transform: [{ scale: 0.55 }], marginHorizontal: -6, marginVertical: -6 },
  eyebrow: { fontSize: 11, fontWeight: '600', letterSpacing: 0.5, textTransform: 'uppercase' },
  waiting: { marginTop: 8, padding: 10, gap: 6, borderWidth: StyleSheet.hairlineWidth, borderStyle: 'dashed', borderRadius: 16 },
  waitingHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 2, paddingBottom: 2 },
  waitingCard: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 12, paddingRight: 8, paddingVertical: 8, borderRadius: 12 },
  pill: { height: 30, paddingHorizontal: 12, borderWidth: StyleSheet.hairlineWidth, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  takeBack: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  dock: { paddingHorizontal: 10, paddingTop: 6 },
  toQuestions: { position: 'absolute', bottom: 10, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 7, maxWidth: '90%', height: 36, paddingLeft: 12, paddingRight: 15, borderWidth: 1, borderRadius: 18, shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
  needsYou: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8, paddingVertical: 8, paddingLeft: 12, paddingRight: 8, borderRadius: 14 },
  composer: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 26 },
  input: { minHeight: 44, maxHeight: 160, paddingHorizontal: 18, paddingTop: 14, paddingBottom: 4, fontSize: 17, lineHeight: 22 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 8, paddingRight: 8, paddingBottom: 8 },
  send: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  attach: { width: 36, height: 36, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
})
