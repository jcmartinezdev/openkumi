// Providers: what bots can run on. Every provider down the left, each with its mark, version and
// whether it is signed in, and a switch for offering it to bots at all; the one that is picked
// opens beside the list with its status, its settings, the models it reports and the bots on it.
import { useEffect, useState } from 'react'
import type { ProviderInfo, Settings } from '@openkumi/shared'
import { richText, t, tx } from '@openkumi/client/i18n'
import { Icon } from './Icon'
import { loadModels, useModelLists } from '@openkumi/client/models'
import { ProviderIcon } from './ProviderIcon'
import { Field, Row, Switch, useSetting } from './settingsUi'
import { api, useStore } from './store'
import { BotHead } from './Mascot'

/** The setting that holds where each engine's program is. */
const PATH_KEY: Record<string, 'codexPath' | 'claudePath' | 'grokPath' | 'agyPath' | 'opencodePath'> = { codex: 'codexPath', 'claude-code': 'claudePath', grok: 'grokPath', antigravity: 'agyPath', opencode: 'opencodePath' }
/** What each provider is, in a line, for the top of its page. */
const ABOUT: Record<string, string> = {
  codex: t('Runs on your ChatGPT plan, through the Codex program installed on this computer. You sign in there, not here.'),
  'claude-code': t('Runs on your Claude plan, through the Claude Code program installed on this computer. You sign in there, not here.'),
  grok: t('Runs on your Grok plan, through the Grok Build program installed on this computer. You sign in there, not here.'),
  antigravity: t('Runs on your Google account’s plan (Gemini, and the other models your plan includes), through the Antigravity CLI installed on this computer. You sign in there, not here.'),
  opencode: t('Runs on the models of your OpenCode login, through the OpenCode CLI installed on this computer. You sign in there, not here.'),
  local: t('Models that run on the computer running OpenKumi, through Ollama or LM Studio. Nothing is sent anywhere and nothing is paid for. Small models often cannot use tools well, so pick one made for tool use.'),
  'openai-compatible': t('Any service that speaks the OpenAI API, such as OpenAI itself or OpenRouter, with a key of your own.'),
  mock: t('Scripted replies, for testing OpenKumi without a model.'),
}

/** How a provider stands, in a few words: for the list and the top of its page. */
function standing(provider: ProviderInfo): string {
  // One that is not found is off for that reason, not because it was switched off.
  if (!provider.connected) return provider.detail
  if (provider.enabled === false) return t('Switched off')
  // The server says how it is signed in, in English: only that part of it is kept.
  return provider.kind === 'cli' ? t('Signed in · {detail}', { detail: provider.detail.replace(/^Signed in with /, '') }) : provider.detail
}

/** When the programs were last looked for, as the button says it. */
function checked(time: number, now: number): string {
  const minutes = Math.floor((now - time) / 60_000)
  return minutes < 1 ? t('Checked just now') : minutes < 60 ? t('Checked {minutes, plural, one {a minute ago} other {# minutes ago}}', { minutes }) : t('Checked over an hour ago')
}

export function Providers({ selected }: { selected?: string }) {
  const providers = useStore((s) => s.providers)
  const off = useSetting('disabledProviders')
  const [checking, setChecking] = useState(false)
  const [checkedAt, setCheckedAt] = useState(0)
  const [now, setNow] = useState(Date.now())
  const provider = providers.find((p) => p.id === selected) ?? providers[0]

  // The programs may have been installed, updated or signed in since the server last looked.
  const check = () => {
    setChecking(true)
    api('POST', '/api/providers/check')
      .then(() => setCheckedAt(Date.now()), () => {})
      .finally(() => setChecking(false))
  }
  useEffect(check, [])
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(tick)
  }, [])

  return (
    <div className="set-scroll">
      <div className="prov-page">
        <header className="prov-top">
          <h2>{t('Providers')}</h2>
          <button className="ghost" disabled={checking} onClick={check}>
            <Icon name="reload" size={14} /> {checking ? t('Checking…') : checkedAt ? checked(checkedAt, now) : t('Check again')}
          </button>
        </header>
        <div className="prov">
          <nav className="prov-list" aria-label={t('Providers')}>
            {providers.map((p) => {
              const enabled = p.enabled !== false
              return (
                <div key={p.id} id={`provider-${p.id}`} className={`prov-item ${p.id === provider?.id ? 'active' : ''} ${enabled ? '' : 'off'}`}>
                  <a href={`#/settings/providers/${p.id}`} aria-current={p.id === provider?.id ? 'page' : undefined}>
                    <ProviderIcon provider={p} size={20} />
                    <span className="prov-item-text">
                      <span className="prov-name">{p.name}{p.version && <span className="prov-version">v{p.version}</span>}</span>
                      <span className={`prov-standing ${p.connected && enabled ? '' : 'dim'}`}>{standing(p)}</span>
                    </span>
                  </a>
                  {/* Only one that was found can be switched on: it comes on by itself once it is. */}
                  <Switch label={t('Use {name} for bots', { name: p.name })} checked={enabled} disabled={!p.connected} onChange={(on) => off.set(on ? off.value.filter((id) => id !== p.id) : [...off.value, p.id])} />
                </div>
              )
            })}
          </nav>
          {provider && <Detail key={provider.id} provider={provider} />}
        </div>
      </div>
    </div>
  )
}

function Detail({ provider }: { provider: ProviderInfo }) {
  const bots = useStore((s) => s.bots).filter((b) => b.provider === provider.id)
  const enabled = provider.enabled !== false
  const switchedOff = useSetting('disabledProviders').value.includes(provider.id)
  const lists = useModelLists(provider.connected ? [provider.id] : [])
  const models = lists.get(provider.id)
  // The list is read again when the page opens: a model may have been added since.
  useEffect(() => {
    if (provider.connected) void loadModels(provider.id, true)
  }, [provider.id, provider.connected])

  return (
    <section className="prov-detail" aria-label={provider.name}>
      <header className="prov-head">
        <ProviderIcon provider={provider} size={26} />
        <h3>{provider.name}</h3>
        <span className="grow" />
        {provider.version && <span className="prov-version">v{provider.version}</span>}
      </header>

      <div className="prov-block">
        <h4>{t('Status')}</h4>
        <p className={provider.connected && enabled ? '' : 'dim'}>
          {provider.connected && enabled && <span className="dot ok" aria-hidden />}
          {standing(provider)}
        </p>
        {!provider.connected && provider.hint && <p className="prov-hint">{provider.hint}</p>}
        {provider.connected && !enabled && <p className="prov-hint">{t('It is not offered as something a bot can run on. Switch it on in the list to use it.')}</p>}
        {!provider.connected && <p className="prov-hint">{switchedOff ? t('It is off until it is found, and you switched it off: switch it on in the list once it is.') : provider.kind === 'cli' ? t('It is off until it is found and signed in. It comes on by itself the next time OpenKumi looks: when this page opens, or when you press the button at its top.') : t('It is off until it is found. It comes on by itself the next time OpenKumi looks: when this page opens, or when you press the button at its top.')}</p>}
        <p className="faint">{ABOUT[provider.id]}</p>
      </div>

      {PATH_KEY[provider.id] && <ProgramPath provider={provider} setting={PATH_KEY[provider.id]} />}
      {provider.id === 'local' && <LocalAddress provider={provider} />}
      {provider.id === 'openai-compatible' && <Compatible provider={provider} />}

      {provider.connected && (
        <div className="prov-block">
          <h4>{t('Models')}{models?.length ? <span className="faint"> · {models.length}</span> : null}</h4>
          {!models ? <p className="faint">{t('Loading…')}</p> : !models.length ? <p className="faint">{t('It lists no models.')}</p> : (
            <ul className="prov-models" aria-label={t('Models of {name}', { name: provider.name })}>
              {models.map((model, i) => <li key={model.id} title={model.description} className={model.older ? 'older' : ''}>{model.name}{i === 0 && model.name !== 'Default' && <span className="pill">{t('default')}</span>}</li>)}
            </ul>
          )}
          <p className="faint">{provider.id === 'opencode'
            ? richText("Runs on providers enabled in OpenCode, including OpenCode Go and Zen. Some free models may retain your data for training. OpenKumi strongly advises against using these models for bots. See <a>OpenCode's privacy information</a> for details on which models train on your data.", {
                a: (label) => <a href="https://opencode.ai/console/go#privacy" target="_blank" rel="noreferrer">{label}</a>,
              })
            : t('What it reports itself. Choose one for a bot from the box where you write to it.')}</p>
        </div>
      )}

      <div className="prov-block">
        <h4>{t('Bots on it')}</h4>
        {bots.length ? (
          <p className="prov-bots">{bots.map((bot) => <a key={bot.id} href={`#/settings/bots/${encodeURIComponent(bot.id)}`}><BotHead bot={bot} />{bot.name}</a>)}</p>
        ) : <p className="faint">{t('No bot runs on it.')}</p>}
      </div>
    </section>
  )
}

function ProgramPath({ provider, setting }: { provider: ProviderInfo; setting: keyof Pick<Settings, 'codexPath' | 'claudePath' | 'grokPath' | 'agyPath' | 'opencodePath'> }) {
  const path = useSetting(setting)
  return (
    <div className="prov-block">
      <h4>{t('Program')}</h4>
      <Row
        title={t('Program path')}
        description={t('Where the {name} program is. Leave empty to have it found.', { name: provider.name })}
        status={provider.path ? richText('Using {path}', { path: <code>{provider.path}</code> }) : undefined}
        reset={path.reset}
        control={<Field label={t('Path of the {name} program', { name: provider.name })} value={path.value} placeholder={t('Found automatically')} onCommit={path.set} />}
      />
    </div>
  )
}

function LocalAddress({ provider }: { provider: ProviderInfo }) {
  const address = useSetting('localUrl')
  return (
    <div className="prov-block">
      <h4>{t('Where it is')}</h4>
      <Row
        title={t('Address')}
        description={t('Ollama and LM Studio are found by themselves. Fill this in only for another program, or another port.')}
        status={provider.baseUrl ? richText('Using {path}', { path: <code>{provider.baseUrl}</code> }) : undefined}
        reset={address.reset}
        control={<Field label={t('Address of the local model server')} value={address.value} placeholder={t('Found automatically')} onCommit={address.set} />}
      />
    </div>
  )
}

function Compatible({ provider }: { provider: ProviderInfo }) {
  const save = (patch: { baseUrl?: string; apiKey?: string }) => api('PUT', '/api/providers/openai-compatible', { baseUrl: provider.baseUrl ?? '', apiKey: '', ...patch })
  return (
    <div className="prov-block">
      <h4>{t('Connection')}</h4>
      <Row title={t('Base URL')} description={t('The address of the API. Clear it to disconnect.')} control={<Field label={t('Base URL')} value={provider.baseUrl ?? ''} placeholder="https://api.openai.com/v1" onCommit={(baseUrl) => save({ baseUrl })} />} />
      <Row title={t('API key')} description={t('Stored on the computer running OpenKumi.')} control={<Field label={t('API key')} type="password" value="" placeholder={provider.connected ? tx('an API key', 'Saved') : tx('an API key', 'None')} onCommit={(apiKey) => save({ apiKey })} />} />
    </div>
  )
}
