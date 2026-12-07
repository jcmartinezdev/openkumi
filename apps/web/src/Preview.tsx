// How a file of a bot's workspace is shown when it is no text to read or edit: a PDF (its pages,
// or the words the bot reads of it), a table, sound, video, and a card for the rest. The pages of
// a PDF are drawn by PdfPages.tsx, loaded only when one is opened.
import { type ReactNode, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { sizeOf } from '@openkumi/client/attachments'
import { type PdfReading, TABLE_ROWS, isNumberColumn, kindInWords, nameOf, readTable, tagOf } from '@openkumi/client/workspace'
import { locale, t } from '@openkumi/client/i18n'
import { Icon } from './Icon'
import { request } from './store'

export const PdfPages = lazy(() => import('./PdfPages'))

/** The most sound or video is fetched to play here; a larger file is opened elsewhere. */
const MAX_MEDIA = 300 * 1024 * 1024
/**
 * The longest recording whose waveform is drawn, in seconds; a longer one gets a plain bar. Taking
 * sound apart holds all of it at its own rate first (up to 48,000 a second, two channels, 4 bytes
 * each): 10 minutes is about 230 MB for a moment.
 */
const MAX_WAVE_SECONDS = 600

/** The words the bot gets from a PDF, page by page, as its read_file tool gives them. */
export function PdfText({ reading, error, botName }: { reading: PdfReading | null; error: string; botName: string }) {
  if (error) return <p className="muted pv-message">{error}</p>
  if (!reading) return <p className="muted pv-message">{t('Loading…')}</p>
  return (
    <div className="pv">
      <div className="pdf-text">
        <p className="pdf-text-note">
          <Icon name="bot" size={14} />
          <span>{t('The words {name} gets when it opens this PDF, as its read_file tool gives them. Pictures, signatures and the layout of tables are not in it.', { name: botName })}</span>
        </p>
        <pre>
          {reading.text.split('\n').map((line, i) => (
            <span key={i} className={/^--- Page \d+ of \d+ ---$/.test(line) ? 'pageline' : undefined}>{line + '\n'}</span>
          ))}
        </pre>
      </div>
    </div>
  )
}

/** A CSV or TSV file as a table: a header that stays, row numbers, numbers lined up on the right. */
export function TableView({ text, tabs }: { text: string; tabs: boolean }) {
  const { header, rows, total, columns } = useMemo(() => readTable(text, tabs), [text, tabs])
  const numbers = useMemo(() => header.map((_, i) => isNumberColumn(rows, i)), [header, rows])
  if (!header.length) return <p className="muted pv-message">{t('This file is empty. Edit it to write something.')}</p>
  return (
    <div className="pv">
      <div className="pv-pad">
        <p className="pv-sub">
          {t('{count, plural, one {{shown} row} other {{shown} rows}}', { count: total, shown: total.toLocaleString(locale()) })} · {t('{count, plural, one {{shown} column} other {{shown} columns}}', { count: columns, shown: columns.toLocaleString(locale()) })} · {tabs ? t('tab-separated') : t('comma-separated')}
          {total > rows.length && ` · ${t('showing the first {count} rows', { count: TABLE_ROWS.toLocaleString(locale()) })}`}
          {columns > header.length && ` · ${t('showing the first {count} columns', { count: header.length })}`}
        </p>
        <div className="pv-table-wrap">
          <table className="pv-table">
            <thead>
              <tr>
                <th className="rn" aria-label={t('Row')} />
                {header.map((cell, i) => <th key={i} className={numbers[i] ? 'num' : undefined}>{cell}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, r) => (
                <tr key={r}>
                  <td className="rn">{r + 1}</td>
                  {row.map((cell, i) => <td key={i} className={numbers[i] ? 'num' : undefined}>{cell}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

/** A file's bytes, fetched with the access code, as an address the window can play from. */
export function useBlob(url: string, wanted: boolean): { src: string | null; blob: Blob | null; failed: boolean } {
  const [got, setGot] = useState<{ url: string; src: string; blob: Blob } | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!wanted) return
    let made = ''
    let current = true
    setFailed(false)
    request('GET', url)
      .then((res) => res.blob())
      .then((blob) => current && setGot({ url, blob, src: (made = URL.createObjectURL(blob)) }), () => current && setFailed(true))
    return () => {
      current = false
      if (made) URL.revokeObjectURL(made)
    }
  }, [url, wanted])
  return got?.url === url ? { src: got.src, blob: got.blob, failed } : { src: null, blob: null, failed }
}

const clock = (s: number) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00')

/** How loud a recording is along its length, in `count` slices from 0 to 1, for its waveform. What is kept is at 3,000 a second. */
async function loudness(blob: Blob, count: number): Promise<number[]> {
  const sound = await new OfflineAudioContext(1, 1, 3000).decodeAudioData(await blob.arrayBuffer())
  const data = sound.getChannelData(0)
  const step = Math.max(1, Math.floor(data.length / count))
  const peaks = Array.from({ length: count }, (_, i) => {
    let most = 0
    for (let j = i * step; j < Math.min(data.length, (i + 1) * step); j++) most = Math.max(most, Math.abs(data[j]))
    return most
  })
  const top = Math.max(...peaks) || 1
  return peaks.map((p) => p / top)
}

/** A recording, with a waveform to see where it is and click to jump, and a speed button. */
export function SoundPlayer({ url, name, size, tooLarge }: { url: string; name: string; size: number; tooLarge: ReactNode }) {
  const { src, blob, failed } = useBlob(url, size <= MAX_MEDIA)
  const audio = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [length, setLength] = useState(0)
  const [speed, setSpeed] = useState(1)
  const [peaks, setPeaks] = useState<number[] | null>(null)
  /** The window cannot play it: a kind of sound it does not know. */
  const [broken, setBroken] = useState(false)
  // Drawn once the recording says how long it is, and only for one short enough to take apart.
  const short = length > 0 && length <= MAX_WAVE_SECONDS
  useEffect(() => {
    setPeaks(null)
    if (!blob || !short) return
    let current = true
    loudness(blob, 96).then((p) => current && setPeaks(p), () => {})
    return () => {
      current = false
    }
  }, [blob, short])
  if (size > MAX_MEDIA) return tooLarge
  if (failed || broken) return <p className="muted pv-message">{broken ? t('This recording could not be played here. Download it to play it.') : t('This recording could not be loaded. Download it to play it.')}</p>
  const at = length ? time / length : 0
  const seek = (to: number) => audio.current && length && (audio.current.currentTime = Math.max(0, Math.min(length, to)))
  // A play cut short (paused again before it began) is no error to show.
  const toggle = () => audio.current && (audio.current.paused ? void audio.current.play().catch(() => {}) : audio.current.pause())
  const bars = peaks ?? Array.from({ length: 96 }, () => 0.18)
  return (
    <div className="pv">
      <div className="pv-pad">
        <div className="pv-audio">
          <button className="pv-play" aria-label={playing ? t('Pause') : t('Play')} disabled={!src} onClick={toggle}><Icon name={playing ? 'pause' : 'play'} size={22} /></button>
          <div>
            <div
              className="wave"
              role="slider"
              tabIndex={0}
              aria-label={t('Where in {name}', { name })}
              aria-valuemin={0}
              aria-valuemax={Math.round(length)}
              aria-valuenow={Math.round(time)}
              aria-valuetext={t('{current} of {total}', { current: clock(time), total: clock(length) })}
              onClick={(e) => {
                const box = e.currentTarget.getBoundingClientRect()
                seek(((e.clientX - box.left) / box.width) * length)
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight') e.preventDefault(), seek(time + 5)
                if (e.key === 'ArrowLeft') e.preventDefault(), seek(time - 5)
                if (e.key === ' ') e.preventDefault(), toggle()
              }}
            >
              {bars.map((p, i) => <i key={i} style={{ height: `${Math.max(8, p * 100)}%` }} className={(i + 0.5) / bars.length <= at ? 'played' : undefined} />)}
            </div>
            <div className="pv-audio-meta">
              <span>{clock(time)}</span>
              <span>/ {clock(length)}</span>
              <span className="grow" />
              <button
                className="pv-speed"
                title={t('Speed')}
                onClick={() => {
                  const next = speed === 1 ? 1.5 : speed === 1.5 ? 2 : 1
                  setSpeed(next)
                  if (audio.current) audio.current.playbackRate = next
                }}
              >
                {speed}×
              </button>
            </div>
          </div>
        </div>
        <p className="pv-caption">{tagOf(name)} · {sizeOf(size)}</p>
        {src && (
          <audio
            ref={audio}
            src={src}
            preload="metadata"
            onLoadedMetadata={(e) => setLength(e.currentTarget.duration)}
            onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onEnded={() => setPlaying(false)}
            onError={() => setBroken(true)}
          />
        )}
      </div>
    </div>
  )
}

/** A video, in the window's own player. */
export function VideoPlayer({ url, name, size, tooLarge }: { url: string; name: string; size: number; tooLarge: ReactNode }) {
  const { src, failed } = useBlob(url, size <= MAX_MEDIA)
  const [broken, setBroken] = useState(false)
  if (size > MAX_MEDIA) return tooLarge
  if (failed || broken) return <p className="muted pv-message">{broken ? t('This video could not be played here. Download it to play it.') : t('This video could not be loaded. Download it to play it.')}</p>
  return (
    <div className="pv">
      <div className="pv-pad">
        {src ? <video className="pv-video" src={src} controls playsInline preload="metadata" aria-label={name} onError={() => setBroken(true)} /> : <p className="muted pv-message">{t('Loading…')}</p>}
        <p className="pv-caption">{tagOf(name)} · {sizeOf(size)}</p>
      </div>
    </div>
  )
}

/** A file that cannot be shown here: what kind of file it is, and where it can be opened. */
export function OtherFile({ path, size, note, openHere, save }: { path: string; size: number; note: string; openHere?: () => void; save: () => void }) {
  return (
    <div className="pv">
      <div className="pv-pad">
        <div className="pv-other">
          <div className="pv-badge">
            <Icon name="file" size={30} />
            {tagOf(path) && <b>{tagOf(path)}</b>}
          </div>
          <h3>{nameOf(path)}</h3>
          <span className="kind">{kindInWords(path)} · {sizeOf(size)}</span>
          <div className="actions">
            {openHere && <button className="primary" onClick={openHere}><Icon name="external" size={14} /> {t('Open on this Mac')}</button>}
            <button onClick={save}><Icon name="download" size={14} /> {t('Download')}</button>
          </div>
          <p>{note}</p>
        </div>
      </div>
    </div>
  )
}
