import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { test } from 'node:test'
import { choicesFor, firstPrompts, membersOf, packs, readTemplateLink, templateLink, templates } from '@openkumi/shared/templates'

test('each website link names a built-in starter and can pass only one of its own preferences', () => {
  const all = [...templates, ...packs]
  assert.equal(new Set(all.map((item) => item.id)).size, all.length)
  for (const { id } of all) {
    assert.deepEqual(readTemplateLink(templateLink({ id })), { id })
    for (const choice of Object.keys(choicesFor(id))) {
      assert.deepEqual(readTemplateLink(templateLink({ id, choice })), { id, choice })
    }
  }
  for (const bad of ['unknown', '__proto__', 'chef?choice=supervised', 'workday?choice=todoist',
    'chef?choice=ticktick&choice=chat', 'chef?choice=constructor', 'chef#anything', '../coder',
    'coder?choice=read&activate=t3-code', 'coder?instructions=hello', 'chef?choice=%63hat']) {
    assert.equal(readTemplateLink('openkumi://templates/' + bad), undefined)
  }
  assert.equal(readTemplateLink('openkumi://sign-in/callback?state=here'), undefined)
})

test('packs resolve to real templates, suggested apps ship, and chat starters work without pairing', () => {
  for (const pack of packs) {
    assert.deepEqual(membersOf(pack).map((bot) => bot.id), pack.members)
    assert.equal(new Set(pack.members).size, pack.members.length)
  }
  const apps = new Set(Object.keys(choicesFor('chef')).filter((key) => key !== 'chat'))
  for (const template of templates) {
    for (const key of template.powers) apps.add(key)
    if (template.routine.needs) assert.ok(template.powers.includes(template.routine.needs))
    assert.ok(firstPrompts(template.id, []).length >= 2)
  }
  for (const id of apps) assert.ok(existsSync(new URL(`../../../apps/server/superpowers/${id}/superpower.json`, import.meta.url)), id)
  assert.equal(firstPrompts('unknown', []), undefined)
  assert.doesNotMatch(firstPrompts('coder', []).join(' '), /T3 Code/)
  assert.match(firstPrompts('coder', ['t3-code']).join(' '), /T3 Code/)
})
