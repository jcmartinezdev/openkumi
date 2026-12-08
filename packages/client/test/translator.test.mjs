// A translator: one language's words, as the website uses them to be made in all its languages at
// once (apps/marketing/src/i18n), whatever language the app itself is in.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { language, startLanguage, t, translator } from '../../shared/src/i18n.ts'

const FILES = '{count, plural, one {# file} other {# files}}'

test('a translator says a text in its own language, and leaves the language in use as it was', () => {
  startLanguage('en', [])
  const es = translator('es', {
    'Hello, {name}': 'Hola, {name}',
    [FILES]: '{count, plural, one {# archivo} other {# archivos}}',
    '<b>Bold</b> text': '<b>Negrita</b> y texto',
    'bot mark::New': 'Nuevo',
  })
  assert.equal(es.t('Hello, {name}', { name: 'Ana' }), 'Hola, Ana')
  assert.equal(es.t(FILES, { count: 1 }), '1 archivo')
  assert.equal(es.t(FILES, { count: 3 }), '3 archivos')
  assert.equal(es.tx('bot mark', 'New'), 'Nuevo')
  assert.equal(es.t('Not said in Spanish yet'), 'Not said in Spanish yet')
  assert.deepEqual(es.rich('<b>Bold</b> text', { b: (inside) => ({ bold: inside }) }), [{ bold: ['Negrita'] }, ' y texto'])
  // The app's own language is untouched.
  assert.equal(language(), 'en')
  assert.equal(t('Hello, {name}', { name: 'Ana' }), 'Hello, Ana')
})

test('a translator for English keeps the English, whatever words it is given', () => {
  const en = translator('en', { 'Hello, {name}': 'Hola, {name}' })
  assert.equal(en.t('Hello, {name}', { name: 'Ana' }), 'Hello, Ana')
  assert.equal(en.t(FILES, { count: 1 }), '1 file')
})
