// Settings › Master prompt: what each bot is for (which the others are told, so they know when to
// pass it work), and a way to read all a bot is told. The master prompt itself comes with OpenKumi
// and is the same for every bot: nothing here changes it.
import { useState } from 'react'
import type { Bot } from '@openkumi/shared'
import { Dialog } from './Modals'
import { Field, Page, Pick, Row, Section } from './settingsUi'
import { api, useStore } from './store'
import { BotHead } from './Mascot'
import { t } from '@openkumi/client/i18n'

export function MasterPrompt() {
  const bots = useStore((s) => s.bots)

  return (
    <Page>
      <p className="set-intro">
        {t('Every bot is told the same master prompt before each step: how to behave, how to work with the other bots, and how OpenKumi works. It comes with OpenKumi and cannot be changed. Into it go the line below for each bot, each bot’s rules from you, and the instructions it writes itself.')}
      </p>

      <Section title={t('What each bot is for')}>
        <Row
          id="team"
          title={t('The team')}
          description={t('Every bot is told the others’ names and these lines, so it knows when to pass a task on. It does so with a message into the other bot’s own conversation, where that bot does the work as itself, with its own logins and superpowers. Only you change these lines: here, or by asking your main assistant.')}
        />
        {bots.map((bot, i) => (
          <Row key={bot.id} title={<><BotHead bot={bot} />{bot.name}{i === 0 && bots.length > 1 && <span className="pill">{t('Main assistant')}</span>}</>}>
            <Field label={t('What {name} is for', { name: bot.name })} className="set-input set-line" value={bot.description} placeholder={t('Say in a line what it is for')} onCommit={(description) => api('PATCH', `/api/bots/${bot.id}`, { description })} />
          </Row>
        ))}
      </Section>

      <Told bots={bots} />
    </Page>
  )
}

/** Everything one bot is told before each turn of its conversation, to read. */
function Told({ bots }: { bots: Bot[] }) {
  const [botId, setBotId] = useState('')
  const [shown, setShown] = useState<{ bot: Bot; text: string } | null>(null)
  const [error, setError] = useState('')
  const bot = bots.find((b) => b.id === botId) ?? bots[0]
  if (!bot) return null
  const show = async () => {
    setError('')
    try {
      const { text } = await api<{ text: string }>('GET', `/api/bots/${bot.id}/instructions`)
      setShown({ bot, text })
    } catch (e: any) {
      setError(e.message)
    }
  }
  return (
    <Section title={t('What a bot is told')}>
      <Row
        id="told"
        title={t('Read it all')}
        description={t('Everything a bot reads before each turn of its conversation: the master prompt, with the other bots, its rules from you, and its own instructions and notes filled in.')}
        status={error && <span className="err">{error}</span>}
        control={
          <div className="set-link-row">
            <Pick label={t('Bot')} value={bot.id} options={bots.map((b) => [b.id, `${b.emoji} ${b.name}`] as const)} onChange={setBotId} />
            <button onClick={show}>{t('Show')}</button>
          </div>
        }
      />
      {shown && (
        <Dialog title={t('What {name} is told', { name: shown.bot.name })} close={() => setShown(null)} full>
          <pre className="prompt-text">{shown.text}</pre>
        </Dialog>
      )}
    </Section>
  )
}
