// A video a bot puts on YouTube, as the window shows it: on the card that asks the owner first,
// with the video itself to play (streamed from the bot's files once it is played), what goes with
// it, and what the owner can change before saying yes; and in the conversation as it goes up.
import { useEffect, useRef, useState } from 'react'
import type { Upload, VideoCard, VideoPrivacy } from '@openkumi/shared'
import { usePowerIcon } from '@openkumi/client/approvals'
import { locale, t } from '@openkumi/client/i18n'
import { fileUrl } from '@openkumi/client/workspace'
import { PRIVACY_WORD, type VideoChanges, changedFrom, changesOf, chaptersOf, sentWords, timeLeft, upWords, uploadMark, videoFacts, videoLength, whenWords } from '@openkumi/client/youtube'
import { Icon } from './Icon'
import { useBlob } from './Preview'
import { api, serverFile, useStore } from './store'

/** The most of a video fetched whole to play on its card, where it cannot be streamed from the environment's address. */
const MAX_FETCHED = 600 * 1024 * 1024

/** What the owner changed of a video on its card (the same as the phone, see VideoChanges), and whether its fields are open; otherwise only who can see it was picked on the card. */
export interface VideoEdit extends VideoChanges {
  open: boolean
}

export const editOf = (video: VideoCard, open: boolean): VideoEdit => ({ ...changesOf(video), open })
export { changedFrom }

/** A picture of the video: its own thumbnail from the bot's files, or the one YouTube has. */
function useCover(botId: string, video: VideoCard): string | null {
  const path = video.thumbnail?.path
  const { src } = useBlob(path ? `${fileUrl(botId, path)}&download=1` : '', !!path)
  return path ? src : (video.thumbnail?.url ?? null)
}

/**
 * The video on its card: its picture, its length, and a button that plays it. A video still in the
 * bot's files streams from an address of its own once the owner presses play, so it starts at once
 * and can be skipped through however long it is; where that address cannot be played from, the file
 * is fetched whole instead. One on YouTube opens there.
 */
export function VideoPlayer({ botId, video, compact }: { botId: string; video: VideoCard; compact?: boolean }) {
  const cover = useCover(botId, video)
  const [playing, setPlaying] = useState(false)
  const [stream, setStream] = useState<string | null>(null)
  const [whole, setWhole] = useState(false)
  const [error, setError] = useState('')
  const tooBig = (video.size ?? 0) > MAX_FETCHED
  const { src: fetched, failed } = useBlob(video.path ? `${fileUrl(botId, video.path)}&download=1` : '', playing && whole && !tooBig)
  const src = whole ? fetched : stream
  const tall = video.short || (!!video.width && !!video.height && video.height >= video.width)
  const play = () => {
    if (video.id) return void window.open(`https://youtu.be/${video.id}`)
    if (!video.path) return
    setPlaying(true)
    setError('')
    api<{ address: string }>('POST', `/api/bots/${encodeURIComponent(botId)}/media?path=${encodeURIComponent(video.path)}`)
      .then(async ({ address }) => setStream((await serverFile(address)).uri))
      .catch((e: Error) => (setError(e.message), setPlaying(false)))
  }
  const length = videoLength(video.seconds)
  const note = error || (failed || (whole && tooBig) ? t('This video could not be played here. Open it in the bot’s files to watch it.') : '')
  return (
    <div className={`yt-player ${tall ? 'tall' : 'wide'}${compact ? ' compact' : ''}${playing ? ' on' : ''}`}>
      {playing && src ? (
        <video src={src} poster={cover ?? undefined} controls autoPlay playsInline aria-label={video.title} onError={() => !whole && setWhole(true)} />
      ) : (
        <>
          {cover ? <img src={cover} alt="" draggable={false} /> : <span className="yt-blank"><Icon name="video" size={28} /></span>}
          {video.short && <span className="yt-kind"><Icon name="play" size={10} />Short</span>}
          {(video.path || video.id) && (
            <button className="yt-play" aria-label={video.id ? t('Watch on YouTube') : t('Play {title}', { title: video.title })} title={video.id ? t('Watch on YouTube') : t('Play')} onClick={play} disabled={playing}>
              {playing && !note ? <span className="spinner" /> : <Icon name={video.id ? 'external' : 'play'} size={video.id ? 20 : 24} />}
            </button>
          )}
          {length && <span className="yt-len">{length}</span>}
          {note && <span className="yt-note">{note}</span>}
        </>
      )}
    </div>
  )
}

/** Who can see it, picked right on the card: a click opens the three choices. */
function PrivacyChip({ value, set, disabled }: { value: VideoPrivacy; set?: (value: VideoPrivacy) => void; disabled?: boolean }) {
  const icon = value === 'public' ? 'globe' : value === 'unlisted' ? 'link' : 'lock'
  if (!set)
    return (
      <span className="yt-vis static">
        <Icon name={icon} size={13} />
        {PRIVACY_WORD[value]}
      </span>
    )
  return (
    <label className="yt-vis" title={t('Who can see it')}>
      <Icon name={icon} size={13} />
      <select aria-label={t('Who can see it')} value={value} disabled={disabled} onChange={(e) => set(e.target.value as VideoPrivacy)}>
        {(['public', 'unlisted', 'private'] as const).map((p) => (
          <option key={p} value={p}>{PRIVACY_WORD[p]}</option>
        ))}
      </select>
      <Icon name="chevron" size={11} />
    </label>
  )
}

/** "2026-12-09T17:00", for a field that picks a day and a time on this computer's clock. */
const localValue = (ms: number) => {
  const d = new Date(ms)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`
}

/** The fields to change a video before it goes up: as the owner leaves them is how it goes. */
function VideoEditor({ edit, set }: { edit: VideoEdit; set: (edit: VideoEdit) => void }) {
  const later = edit.publishAt !== null
  return (
    <div className="yt-edit">
      <label>
        {t('Title')}
        <input className="yt-field title" aria-label={t('Title')} value={edit.title} maxLength={100} onChange={(e) => set({ ...edit, title: e.target.value })} />
      </label>
      <label>
        {t('Description')}
        <textarea className="yt-field" aria-label={t('Description')} value={edit.description} rows={Math.min(10, Math.max(4, edit.description.split('\n').length + 1))} onChange={(e) => set({ ...edit, description: e.target.value })} />
      </label>
      <div className="yt-edit-row">
        <span>{t('Who can see it')}</span>
        <span className="segmented" role="group" aria-label={t('Who can see it')}>
          {(['public', 'unlisted', 'private'] as const).map((p) => (
            <button key={p} className={edit.privacy === p ? 'active' : ''} aria-pressed={edit.privacy === p} disabled={later && p !== 'public'} onClick={() => set({ ...edit, privacy: p })}>
              {PRIVACY_WORD[p]}
            </button>
          ))}
        </span>
      </div>
      <div className="yt-edit-row">
        <span>{t('When')}</span>
        <span className="segmented" role="group" aria-label={t('When it goes public')}>
          <button className={!later ? 'active' : ''} aria-pressed={!later} onClick={() => set({ ...edit, publishAt: null })}>{t('Now')}</button>
          <button className={later ? 'active' : ''} aria-pressed={later} onClick={() => set({ ...edit, privacy: 'public', publishAt: edit.publishAt ?? Math.ceil((Date.now() + 86_400_000) / 3_600_000) * 3_600_000 })}>{t('Later')}</button>
        </span>
        {later && <input className="yt-field when" type="datetime-local" aria-label={t('When it goes public')} value={localValue(edit.publishAt!)} min={localValue(Date.now() + 5 * 60_000)} onChange={(e) => e.target.value && set({ ...edit, publishAt: new Date(e.target.value).getTime() })} />}
      </div>
    </div>
  )
}

/**
 * A video on a card, drawn as itself: the video to play first, then its title, channel, who can see
 * it and when, its description with its chapters, and the rest of what goes with it. With `edit`
 * the owner can change it there. A video already on YouTube shows what changes (`lines`) instead.
 */
export function VideoView({ botId, video, lines, edit, setEdit, busy }: { botId: string; video: VideoCard; lines?: { label: string; value: string }[]; edit?: VideoEdit | null; setEdit?: (edit: VideoEdit | null) => void; busy?: boolean }) {
  const [whole, setWhole] = useState(false)
  const shown = edit ?? editOf(video, false)
  const chapters = chaptersOf(shown.description)
  const tall = video.short || (!!video.width && !!video.height && video.height >= video.width)
  const thumb = useCover(botId, video)
  const facts = videoFacts(video)
  const pick = setEdit && video.path ? (privacy: VideoPrivacy) => setEdit({ ...(edit ?? editOf(video, false)), privacy, ...(privacy !== 'public' ? { publishAt: null } : {}) }) : undefined
  const details = edit?.open ? (
    <VideoEditor edit={edit} set={(next) => setEdit?.(next)} />
  ) : (
    <div className="yt-details">
      <div className="yt-title">{shown.title}</div>
      <div className="yt-meta">
        <b>{video.channel}</b>
        <span className="yt-dot">·</span>
        <PrivacyChip value={shown.privacy} set={pick} disabled={busy} />
        {shown.publishAt ? (
          <>
            <span className="yt-when"><Icon name="calendar" size={13} />{whenWords(shown.publishAt)}</span>
            <span>{t('Private until then')}</span>
          </>
        ) : video.path && setEdit ? (
          <>
            <span className="yt-dot">·</span>
            <span>{t('Goes up when you say yes')}</span>
          </>
        ) : null}
      </div>
      {shown.description && (
        <>
          <div className={`yt-desc${whole ? '' : ' clamp'}`}>{shown.description}</div>
          {shown.description.split('\n').length > 3 || shown.description.length > 220 ? (
            <button className="action-more" aria-expanded={whole} onClick={() => setWhole(!whole)}>
              {whole ? t('Show less') : t('Show the whole description')}
              <Icon name="chevron" size={12} />
            </button>
          ) : null}
        </>
      )}
      {chapters.length > 0 && (
        <div className="yt-chapters">
          <span className="faint">{t('{count} chapters', { count: chapters.length })}</span>
          {chapters.slice(0, 5).map((c) => (
            <span key={c.at} className="yt-chip"><b>{c.time}</b>{c.title}</span>
          ))}
          {chapters.length > 5 && <span className="yt-chip">+{chapters.length - 5}</span>}
        </div>
      )}
    </div>
  )
  const factsList = video.path ? (
    <dl className={`action-fields yt-fields${tall ? ' one' : ''}`}>
      {facts.map((f) => (
        <div key={f.label}>
          <dt>{f.label}</dt>
          <dd>
            {f.thumbnail && thumb && <img className={`yt-thumb${tall ? ' tall' : ''}`} src={thumb} alt="" />}
            {f.value}
          </dd>
        </div>
      ))}
    </dl>
  ) : lines?.length ? (
    // A video already up: what changes, from what to what.
    <dl className="action-fields yt-changes">
      {lines.map((line, i) => (
        <div key={i}>
          <dt>{line.label}</dt>
          <dd>{line.value}</dd>
        </div>
      ))}
    </dl>
  ) : null
  if (tall)
    return (
      <div className="yt-short">
        <VideoPlayer botId={botId} video={video} />
        <div className="yt-side">
          {details}
          {!edit?.open && factsList}
          {!edit?.open && video.short && video.path && video.thumbnail?.path && <p className="yt-note-line"><Icon name="info" size={13} />{t('YouTube takes a Short’s thumbnail once it has processed it, which is done by itself.')}</p>}
        </div>
      </div>
    )
  return (
    <>
      <VideoPlayer botId={botId} video={video} />
      {details}
      {!edit?.open && factsList}
    </>
  )
}

// ---- going up

/** How fast an upload goes, from when this window first saw it going, for the time left. */
function useTimeLeft(item: number, sent: number, size: number, going: boolean): string {
  const first = useRef<{ at: number; sent: number } | null>(null)
  const [, tick] = useState(0)
  useEffect(() => {
    if (!going) return void (first.current = null)
    if (!first.current) first.current = { at: Date.now(), sent }
  }, [going, sent])
  useEffect(() => {
    if (!going) return
    const t = setInterval(() => tick((n) => n + 1), 2000)
    return () => clearInterval(t)
  }, [going, item])
  return going && first.current ? timeLeft(first.current, { at: Date.now(), sent }, size) : ''
}

/**
 * A video going up to YouTube, in the conversation: its picture and title, and how far it got (the
 * bytes sent, as they go; YouTube processing it; up, with its address; waiting for YouTube; failed
 * or stopped). One still going can be stopped.
 */
export function UploadCard({ id, at, upload, botId }: { id: number; at: number; upload: Upload; botId: string }) {
  const live = useStore((s) => s.uploads[id])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const cover = useCover(botId, upload.video)
  const icon = usePowerIcon(upload.power)
  const going = upload.state === 'uploading'
  const sent = going ? Math.max(live?.sent ?? 0, upload.sent) : upload.sent
  const left = useTimeLeft(id, sent, upload.size, going)
  const mark = uploadMark(upload)
  const tall = upload.video.short || (!!upload.video.width && !!upload.video.height && upload.video.height >= upload.video.width)
  const stop = () => {
    setBusy(true)
    setError('')
    api('POST', `/api/bots/${encodeURIComponent(botId)}/uploads/${encodeURIComponent(upload.id)}/stop`).catch((e: Error) => (setError(e.message), setBusy(false)))
  }
  const copy = () => upload.url && void navigator.clipboard.writeText(upload.url).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1500)))
  const markIcon = upload.state === 'done' ? 'check' : upload.state === 'scheduled' ? 'calendar' : upload.state === 'stopped' ? 'x' : upload.state === 'failed' ? 'info' : upload.state === 'waiting' ? 'clock' : null
  const length = videoLength(upload.video.seconds)
  return (
    <div data-item={id} className={`action-card upload ${upload.state}`}>
      <div className="action-head">
        <span className="action-app" aria-hidden>
          {icon ? <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(icon)}`} alt="" draggable={false} /> : upload.powerName.slice(0, 1)}
        </span>
        <b className="grow">{upload.powerName}</b>
        <span className={`action-outcome ${mark.tone}`}>
          {markIcon ? <Icon name={markIcon} size={13} /> : <span className="spin" aria-hidden />}
          {mark.word}
        </span>
        <span className="action-time" title={new Date(at).toLocaleString(locale())}>{new Date(at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })}</span>
      </div>
      <div className="yt-row">
        <div className={`yt-cover${tall ? ' tall' : ''}`}>
          {/* The mark stays under the picture, for one that does not load. */}
          <span className="yt-blank"><Icon name="video" size={20} /></span>
          {cover && <img src={cover} alt="" draggable={false} onError={(e) => (e.currentTarget.style.display = 'none')} />}
          {length && <span className="yt-len">{length}</span>}
        </div>
        <div className="grow">
          <div className="yt-title sm">{upload.video.title}</div>
          {going && (
            <>
              <div className="yt-sub"><Icon name={upload.video.privacy === 'public' ? 'globe' : upload.video.privacy === 'unlisted' ? 'link' : 'lock'} size={12} />{upload.video.publishAt ? t('Private until {when}, then public', { when: whenWords(upload.video.publishAt) }) : t('{privacy, select, public {Public once it’s up} unlisted {Unlisted once it’s up} other {Private once it’s up}}', { privacy: upload.video.privacy })} · {upload.video.path?.split('/').pop()}</div>
              <div className="yt-bar" role="progressbar" aria-valuemin={0} aria-valuemax={upload.size} aria-valuenow={sent} aria-label={t('Sent')}><i style={{ width: `${Math.min(100, (sent / Math.max(1, upload.size)) * 100)}%` }} /></div>
              <div className="yt-bar-text"><span>{sentWords(sent, upload.size)}</span><span>{left}</span></div>
            </>
          )}
          {upload.state === 'processing' && (
            <div className="yt-steps">
              <div className="done"><Icon name="check" size={13} />{t('Uploaded')}</div>
              {(upload.steps ?? []).map((s) => (
                <div key={s.name} className={s.ok ? 'done' : 'off'} title={s.note}><Icon name={s.ok ? 'check' : 'info'} size={13} />{s.ok ? s.name : `${s.name}: ${s.note}`}</div>
              ))}
              <div className="now"><span className="spin" aria-hidden />{t('YouTube is making it ready to watch.')}</div>
            </div>
          )}
          {(upload.state === 'done' || upload.state === 'scheduled') && (
            <>
              <div className="yt-sub"><Icon name={upload.state === 'scheduled' || upload.video.privacy === 'private' ? 'lock' : upload.video.privacy === 'unlisted' ? 'link' : 'globe'} size={12} />{upWords(upload)}</div>
              {(upload.steps ?? []).filter((s) => !s.ok).map((s) => (
                <div key={s.name} className="yt-sub off"><Icon name="info" size={12} />{s.name}: {s.note}</div>
              ))}
              {upload.note && <div className="yt-sub"><Icon name="info" size={12} />{upload.note}</div>}
              {upload.url && (
                <div className="yt-actions">
                  <button className="small" onClick={() => window.open(upload.state === 'scheduled' ? `https://studio.youtube.com/video/${upload.videoId}/edit` : upload.url)}>
                    <Icon name="external" size={12} />
                    {upload.state === 'scheduled' ? t('Open in YouTube Studio') : t('Open on YouTube')}
                  </button>
                  <button className="small ghost" onClick={copy}><Icon name={copied ? 'check' : 'copy'} size={12} />{copied ? t('Copied') : t('Copy link')}</button>
                </div>
              )}
            </>
          )}
          {upload.state === 'waiting' && <div className="yt-sub">{upload.note}{upload.until ? ` ${t('It goes up by itself after {when}.', { when: whenWords(upload.until) })}` : ''}</div>}
          {upload.state === 'failed' && <div className="yt-sub failed">{upload.note || t('It could not be uploaded.')}</div>}
          {upload.state === 'stopped' && <div className="yt-sub">{upload.note || t('You stopped it. Nothing of it is on YouTube.')}</div>}
          {error && <div className="yt-sub failed">{error}</div>}
        </div>
      </div>
      {(going || upload.state === 'waiting') && (
        <div className="action-foot">
          <span className="grow">{going ? t('It goes on with the window closed, and picks up where it stopped after a sleep.') : t('Nothing of it is on YouTube yet.')}</span>
          <button className="small ghost" disabled={busy} onClick={stop}>{going ? t('Stop') : t('Don’t upload')}</button>
        </div>
      )}
    </div>
  )
}
