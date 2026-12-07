// Work a bot has OpenKumi follow in an app (a T3 Code thread), in the conversation: a card that
// says where it stands as it goes, from which the owner can stop following it, and the line that
// stands for a message waking the bot about it.
import { useState } from 'react'
import type { Follow, FollowNote } from '@openkumi/shared'
import { usePowerIcon } from '@openkumi/client/approvals'
import { followAbout, followLine, followMark, followNoteWords, stillFollowed, stopFollowingPath } from '@openkumi/client/follows'
import { locale, t } from '@openkumi/client/i18n'
import { Icon } from './Icon'
import { api } from './store'

const MARK_ICON = { done: 'check', failed: 'info', interrupted: 'x', unfollowed: 'x', lost: 'info' } as const

/** The card of work a bot follows: what it is and in which app, where it stands, and, while it is followed, a way to stop. */
export function FollowCard({ id, at, follow, botId }: { id: number; at: number; follow: Follow; botId: string }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const icon = usePowerIcon(follow.power)
  const mark = followMark(follow)
  const going = stillFollowed(follow.state)
  const about = followAbout(follow)
  const stop = () => {
    setBusy(true)
    setError('')
    api('POST', stopFollowingPath(botId, follow.id)).catch((e: Error) => (setError(e.message), setBusy(false)))
  }
  const markIcon = follow.state === 'following' || follow.state === 'needs_you' ? null : MARK_ICON[follow.state]
  return (
    <div data-item={id} className={`action-card follow ${follow.state}`}>
      <div className="action-head">
        <span className="action-app" aria-hidden>
          {icon ? <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(icon)}`} alt="" draggable={false} /> : follow.powerName.slice(0, 1)}
        </span>
        <b className="grow">{follow.powerName}</b>
        <span className={`action-outcome ${mark.tone}`}>
          {markIcon ? <Icon name={markIcon} size={13} /> : follow.state === 'needs_you' ? <Icon name="bell" size={12} /> : <span className="spin" aria-hidden />}
          {mark.word}
        </span>
        <span className="action-time" title={new Date(at).toLocaleString(locale())}>{new Date(at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })}</span>
      </div>
      <div className="follow-body">
        <div className="yt-title sm">{follow.title}</div>
        <div className="yt-sub">{followLine(follow)}</div>
        {about && <div className={`yt-sub${follow.state === 'lost' || follow.state === 'failed' ? ' failed' : ''}`}><Icon name="info" size={12} />{about}</div>}
        {error && <div className="yt-sub failed">{error}</div>}
      </div>
      {going && (
        <div className="action-foot">
          <span className="grow">{t('No model runs while it waits. The bot is told when it’s done.')}</span>
          <button className="small ghost" disabled={busy} onClick={stop}>{t('Stop following')}</button>
        </div>
      )}
    </div>
  )
}

/** A message that woke the bot about work it follows, as a line: the card above says the rest. */
export function FollowNoteLine({ id, note }: { id: number; note: FollowNote }) {
  return (
    <div data-item={id} className="notice follow-note">
      <Icon name={note.state === 'done' ? 'check' : note.state === 'needs_you' ? 'bell' : 'info'} size={12} />
      {followNoteWords(note)}
    </div>
  )
}
