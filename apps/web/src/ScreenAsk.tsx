// A temporary view on the same conversation as the main window. The original bitmap belongs
// to ScreenPicker. It never becomes a draft attachment, even when the bot runs on another computer.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { Bot, Item, Thread } from '@openkumi/shared'
import { markRead, unread } from '@openkumi/client/attention'
import { useBotOrder } from '@openkumi/client/bots'
import { useDictation } from '@openkumi/client/dictation'
import { t } from '@openkumi/client/i18n'
import { openQuestions } from '@openkumi/client/questions'
import { shrink } from './Attachments'
import { desktop, reason } from './desktop'
import { DictationFailed, Listening, MicButton, useListener } from './Dictation'
import { Icon } from './Icon'
import { CopyButton, Markdown } from './Markdown'
import { Mascot } from './Mascot'
import { getPrefs } from './prefs'
import { ScreenPicker, type Selection } from './ScreenPicker'
import { beside, drawCrop, type Area } from './screenSelection'
import { api, mainThread, openThread, request, stateNow, useStore, type State } from './store'
import './screenAsk.css'

interface Question {
  thread: string
  id: string
  text: string
  area: Area
}

const end = () => window.close()
const cardWidth = 362

// A server can reconnect during encoding or upload. Check right before each
// POST since older servers would treat the question as an ordinary message.
function unavailable(state: State) {
  if (!state.connected) return t('Offline')
  if (!state.about.screenAsk) return t('Update OpenKumi on the computer running this bot to ask about your screen.')
  return ''
}

function checkServer() {
  const problem = unavailable(stateNow())
  if (problem) throw new Error(problem)
}

async function upload(bot: string, selection: Selection) {
  const { image, size, area, marks } = selection
  const canvas = document.createElement('canvas')
  drawCrop(canvas, image, size, area, marks)
  const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!png) throw new Error(t('Could not capture the screen.'))
  const { body, name } = await shrink(new File([png], 'selection.png', { type: 'image/png' }))
  if (body.size > 3_750_000) throw new Error(t('Select a smaller area.'))
  checkServer()
  const staged = await request('POST', '/api/bots/' + encodeURIComponent(bot) + '/attachments?name=' + encodeURIComponent(name), body)
  return (await staged.json()).id as string
}

// A busy bot can finish an earlier request before our message leaves the queue.
// Never display its answer, or a later conversation, in the floating window.
function screenReply(items: Item[] | undefined, question: Question) {
  const at = items?.findIndex(({ data }) => data.type === 'message' && data.role === 'user' && data.screenAskId === question.id) ?? -1
  let text = ''
  let notice = ''
  let last = 0
  let latest = at >= 0
  if (items && at >= 0) {
    for (let i = at + 1; i < items.length; i++) {
      const { id, data } = items[i]
      if (data.type === 'message') {
        if (data.role === 'user' || data.proactive) {
          latest = false
          break
        }
        text = data.text
        if (data.stopped) notice = t('Open the conversation to continue.')
        last = id
      }
      if (data.type === 'notice' && data.level === 'error') notice = data.text
      if (data.type === 'notice' && data.level === 'info' && data.text === 'Stopped.') notice = t('Stopped')
    }
  }
  return { text, notice, last, latest }
}

function Answer({ question, botId, thread }: { question: Question; botId: string; thread?: Thread }) {
  const { thread: id } = question
  const connected = useStore((s) => s.connected)
  const items = useStore((s) => s.items[id])
  const partial = useStore((s) => s.partial[id]?.text)
  const waiting = useStore((s) => s.queue.some((q) => q.threadId === id && q.message.screenAskId === question.id))
  const [loadError, setLoadError] = useState('')
  useEffect(() => {
    if (connected) void openThread(id).then(() => setLoadError(''), (e) => setLoadError(reason(e)))
  }, [id, connected])
  const { text, notice, last, latest } = screenReply(items, question)
  const live = latest && thread?.status === 'running'
  const response = (live && partial) || text
  useEffect(() => {
    if (!thread || !last || thread.told !== last || !unread(thread)) return
    const read = () => void markRead(thread).catch(() => {})
    if (document.hasFocus()) read()
    else {
      window.addEventListener('focus', read, { once: true })
      return () => window.removeEventListener('focus', read)
    }
  }, [thread, last])
  let status = loadError || notice
  if (!connected) status = t('Offline')
  else if (!status) {
    if (thread?.approvals?.length || thread?.held) status = t('Open the conversation to continue.')
    else if (waiting) status = t('Waiting for the bot…')
    else if (live || !items) status = t('Working…')
    else if (!response && thread?.flag?.kind !== 'answer') status = t('Open the conversation to continue.')
  }
  return <>
    <div className="screen-answer" aria-live="polite">
      <div className="screen-question">{question.text}</div>
      {response && <Markdown text={response} live={live} />}
      {status && <small role="status">{status}</small>}
    </div>
    <div className="screen-actions">
      {response && <CopyButton text={response} />}
      <button className="ghost" onClick={() => void desktop.screen.open(botId)}><Icon name="area" size={14} />{t('New selection')}</button>
    </div>
  </>
}

function Anchored({ selection, children }: { selection: Selection; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null)
  const { size, area } = selection
  useLayoutEffect(() => {
    const card = ref.current!
    const place = () => {
      const rect = { ...area, x: size.x + area.x, y: size.y + area.y }
      const { x, y } = beside(rect, card.offsetWidth, card.offsetHeight, innerWidth, innerHeight)
      card.style.left = Math.round(x) + 'px'
      card.style.top = Math.round(y) + 'px'
      card.dataset.side = x > rect.x + rect.width ? 'right' : x + card.offsetWidth < rect.x ? 'left' : ''
      card.dataset.list = y + 310 > innerHeight && y > innerHeight / 2 ? 'up' : 'down'
      card.style.setProperty('--tip', (rect.y + rect.height / 2 - y) + 'px')
    }
    place()
    const observer = new ResizeObserver(place)
    observer.observe(card)
    return () => observer.disconnect()
  }, [size, area])
  return <section ref={ref} className="screen-card anchored" style={{ width: cardWidth }}>{children}</section>
}

// Resize the native window with the answer. Transparent margins would otherwise
// intercept clicks meant for the application underneath.
function Floating({ area, children }: { area: Area; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const card = ref.current!
    const { x, y } = beside(area, cardWidth, card.offsetHeight, innerWidth, innerHeight)
    const resize = () => desktop.screen.float(x - 10, y - 10, cardWidth + 20, card.offsetHeight + 20)
    const observer = new ResizeObserver(resize)
    observer.observe(card)
    resize()
    return () => observer.disconnect()
  }, [area])
  return <section ref={ref} className="screen-card screen-floating">{children}</section>
}

function Face({ bot }: { bot: Bot }) {
  return <><Mascot look={bot.look} emoji={bot.emoji} crop="head" /><strong>{bot.name}</strong></>
}

export function ScreenAsk({ initialBot }: { initialBot: string }) {
  const { listed } = useBotOrder()
  const bots = useStore((s) => s.bots)
  const connected = useStore((s) => s.connected)
  const problem = useStore(unavailable)
  const [chosen, setChosen] = useState('')
  const [choosing, setChoosing] = useState(false)
  const [question, setQuestion] = useState<Question>()
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [draft, setDraft] = useState('')
  const bot = chosen ? bots.find((b) => b.id === chosen) : bots.find((b) => b.id === initialBot) ?? listed[0]
  const thread = useStore((s) => question ? s.threads.find((v) => v.id === question.thread) : mainThread(s.threads, bot?.id ?? ''))
  const answering = openQuestions(thread).length > 0
  const environment = desktop.initial.connection!
  const input = useRef<HTMLTextAreaElement>(null)
  const picker = useRef<HTMLDivElement>(null)
  const inFlight = useRef(false)
  const listener = useListener()
  const dictating = useDictation(listener, (value) => setDraft(value))
  const speaking = dictating.phase !== 'off'
  const locked = sending || speaking

  // Activity elsewhere can reorder the sidebar as the question is being typed.
  useEffect(() => {
    if (!chosen && bot) setChosen(bot.id)
  }, [chosen, bot])

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (choosing) setChoosing(false)
      else if (speaking) dictating.cancel()
      else end()
    }
    const outside = (e: PointerEvent) => { if (!picker.current?.contains(e.target as Node)) setChoosing(false) }
    window.addEventListener('keydown', key)
    window.addEventListener('pointerdown', outside)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('pointerdown', outside)
    }
  }, [choosing, speaking, dictating])

  const send = async (value: string, selection?: Selection) => {
    const text = value.trim()
    if (!bot || !text || problem || answering || inFlight.current) return
    const area = selection ? { ...selection.area, x: selection.size.x + selection.area.x, y: selection.size.y + selection.area.y } : question?.area
    if (!area) return
    const base = '/api/bots/' + encodeURIComponent(bot.id)
    const id = crypto.randomUUID()
    inFlight.current = true
    if (dictating.failure?.code === 'interrupted') dictating.dismiss()
    setSending(true)
    setError('')
    setChoosing(false)
    let file: string | undefined
    try {
      if (selection) file = await upload(bot.id, selection)
      checkServer()
      const endpoint = question ? '/api/threads/' + encodeURIComponent(question.thread) : base
      const sent = await api<Thread>('POST', endpoint + '/messages', { text, screenAskId: id, attachments: file ? [file] : [] })
      const thread = question?.thread ?? sent.id
      setDraft('')
      setQuestion({ thread, id, text, area })
    } catch (e) {
      if (file) void api('DELETE', base + '/attachments/' + file).catch(() => {})
      setError(reason(e))
    } finally {
      inFlight.current = false
      setSending(false)
    }
  }

  function contents(selection?: Selection, review?: () => void) {
    const label = question ? t('Ask a follow-up…') : t('Ask about this area…')
    const submit = () => speaking ? dictating.finish((value) => void send(value, selection)) : void send(draft, selection)
    return <>
      <div className="screen-row screen-head">
        <div ref={picker} className="screen-bots">
          <button className="ghost" disabled={locked || !!question} aria-label={t('Choose a bot')} aria-expanded={choosing} onClick={() => setChoosing(!choosing)}>
            {bot ? <Face bot={bot} /> : t('Choose a bot')}
            {!question && <Icon name="chevron" size={12} />}
          </button>
          {choosing && <div className="screen-card screen-list">
            {listed.map((b) => <button key={b.id} className="ghost" onClick={() => { setChosen(b.id); setChoosing(false); input.current?.focus() }}>
              <Face bot={b} />{b.id === bot?.id && <Icon name="check" size={15} />}
            </button>)}
          </div>}
        </div>
        <span className="grow" />
        {review && <button className="icon" title={t('Review selection')} aria-label={t('Review selection')} disabled={locked} onClick={review}><Icon name="compose" size={16} /></button>}
        {(question || answering) && bot && <button className="icon" title={t('Open conversation')} aria-label={t('Open conversation')} onClick={() => desktop.screen.chat(bot.id, question?.thread ?? thread?.id)}><Icon name="external" size={16} /></button>}
        <button className="icon" title={t('Close')} aria-label={t('Close')} onClick={end}><Icon name="x" size={17} /></button>
      </div>
      {question && <Answer key={question.id} question={question} botId={chosen} thread={thread} />}
      {error && error !== problem && <small className="screen-error" role="alert">{error}</small>}
      {problem && (!question || connected) && <small role="status">{problem}</small>}
      {answering && <small role="status">{t('Open the conversation to continue.')}</small>}
      {selection && (!environment.local || environment.person) && <small className="screen-target">{[environment.name, environment.person].filter(Boolean).join(' · ')}</small>}
      <DictationFailed dictating={dictating} />
      <div className={question ? 'screen-input follow-up' : 'screen-input'}>
        <textarea autoFocus ref={input} placeholder={label} aria-label={label} value={draft} rows={question ? 1 : 2}
          readOnly={locked} onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing && !e.shiftKey && (getPrefs().enterSends || e.metaKey || e.ctrlKey)) {
              e.preventDefault()
              submit()
            }
          }} />
        <div className="screen-row">
          {speaking && listener ? <Listening dictating={dictating} listener={listener} /> : <>
            {review && <button disabled={sending} className="ghost screen-only" onClick={review}><Icon name="area" size={14} />{t('Only this area')}</button>}
            <span className="grow" />
            {listener && !sending && <MicButton start={() => dictating.start(draft, input.current?.selectionStart, input.current?.selectionEnd)} />}
          </>}
          <button className="primary screen-send" disabled={!!problem || !bot || answering || sending || (!speaking && !draft.trim())} onClick={submit} title={t('Send')} aria-label={t('Send')}>
            {sending ? <span className="spinner" /> : <Icon name="up" size={17} />}
          </button>
        </div>
      </div>
    </>
  }

  return question
    ? <Floating area={question.area}>{contents()}</Floating>
    : <ScreenPicker locked={locked}>{(selection, review) => <Anchored selection={selection}>{contents(selection, review)}</Anchored>}</ScreenPicker>
}
