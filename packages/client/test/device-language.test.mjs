// How the apps name the language a computer or phone is set to, for what they record
// (deviceLanguage, packages/shared/src/i18n.ts): every name it gives is one the server sends, and
// the country or script is kept only where it decides which translation people need.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { LANGUAGES, deviceLanguage, pickLanguage } from '../../shared/src/i18n.ts'
import { APP_LANGUAGES, DEVICE_LANGUAGES, EVENTS } from '../../../apps/server/src/telemetry-events.ts'

test('a computer’s or phone’s first language is named alone, but for Portuguese and Chinese', () => {
  const cases = [
    [['fr-CA', 'en-US'], 'fr'],
    [['en-GB'], 'en'],
    [['de_AT'], 'de'],
    [['es-419'], 'es'],
    [['pt-BR'], 'pt-BR'],
    [['pt_BR'], 'pt-BR'],
    [['pt-PT'], 'pt-PT'],
    [['pt-AO'], 'pt-PT'],
    [['pt'], 'pt'],
    [['zh-Hans-CN'], 'zh-Hans'],
    [['zh-CN'], 'zh-Hans'],
    [['zh-TW'], 'zh-Hant'],
    [['zh-Hant-TW'], 'zh-Hant'],
    [['zh-HK'], 'zh-Hant'],
    [['zh-Hans-HK'], 'zh-Hans'],
    [['nb-NO'], 'no'],
    [['iw-IL'], 'he'],
    [['fil-PH'], 'fil'],
    [['ja-JP'], 'ja'],
    // Nothing, or something that is no language tag, says nothing about the person.
    [[], 'other'],
    [[''], 'other'],
    [['My Phone'], 'other'],
  ]
  for (const [tags, named] of cases) assert.equal(deviceLanguage(tags), named, JSON.stringify(tags))
})

test('every language the apps are in is one the server sends, and is named so on a device set to it', () => {
  assert.deepEqual([...APP_LANGUAGES], LANGUAGES.map((l) => l.id))
  assert.deepEqual(EVENTS['app opened'].carries.language.is, APP_LANGUAGES)
  for (const { id } of LANGUAGES) {
    const named = deviceLanguage([id === 'pt' ? 'pt-BR' : id])
    assert.ok(DEVICE_LANGUAGES.includes(named), `${named} is not on the server's list`)
    assert.equal(pickLanguage([named]), id)
  }
  assert.ok(DEVICE_LANGUAGES.includes('other'), 'A language off the list must go as “other”')
})
