import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'

const require = createRequire(import.meta.url)
require.extensions['.css'] = () => {}
Object.assign(globalThis, { __VERSION__: 'test' })
const { Home }: typeof import('../src/ui/home.ts') = require('../src/ui/home.ts')
const {
  battlefield,
  entries,
  rankInfo,
}: typeof import('../src/ui/battlefields.ts') = require('../src/ui/battlefields.ts')
const { prefs }: typeof import('../src/prefs.ts') = require('../src/prefs.ts')
Reflect.deleteProperty(globalThis, '__VERSION__')
delete require.extensions['.css']

test('ARAM queue and invite are optional and preserve the solo and room setup', () => {
  for (const [lang, find, invite] of [
    ['tw', '線上配對', '邀請好友組隊'],
    ['en', 'Find Match', 'Invite friends to a party'],
    ['cn', '在线匹配', '邀请好友组队'],
  ] as const) {
    prefs.lang = lang
    prefs.mode = 'aram'
    const offline = battlefield('farm')
    const online = battlefield('farm', true)
    assert.doesNotMatch(offline, /(?:queue|party)-aram/)
    assert.ok(online.includes('data-act="queue-aram"') && online.includes(find))
    assert.ok(online.includes(`data-act="party-aram" aria-label="${invite}"`))
    assert.equal(online.split('<footer')[0], offline.split('<footer')[0])
    for (const action of ['play', 'create', 'rooms']) assert.ok(online.includes(`data-act="${action}"`))
    for (const mode of ['duel', 'classic'] as const) {
      prefs.mode = mode
      assert.doesNotMatch(battlefield('farm', true), /(?:queue|party)-aram/)
    }
  }
})

test('the Ranked card uses the season tier and protection, including zero, with local fallback', () => {
  prefs.lang = 'en'
  const profile = { rank: () => 'Silver 1★', tier: 1, protection: 73 }
  const online = entries(rankInfo(profile, { stars: 28, protection: 0 }))
  assert.match(online, /Starlight 3★/)
  assert.match(online, /Star protection 0\/100/)
  assert.match(online, /width:0%/)
  const practice = entries(rankInfo(profile))
  assert.match(practice, /Silver 1★/)
  assert.match(practice, /width:73%/)
})

test('Home routes Ranked, direct ARAM, party and active reconnect independently', (t) => {
  let banner = ''
  const book = {
    querySelector: () =>
      banner
        ? {
            remove: () => {
              banner = ''
            },
          }
        : null,
    insertAdjacentHTML: (_position: string, html: string) => {
      banner += html
    },
  }
  class Menu extends EventTarget {
    dataset = { act: '' }
    querySelector() {
      return book
    }
    closest() {
      return this
    }
    click(act: string) {
      this.dataset.act = act
      this.dispatchEvent(new Event('click'))
    }
  }
  const globals = { document: new EventTarget(), window: new EventTarget(), Element: Menu }
  Object.assign(globalThis, globals)
  t.after(() => {
    for (const name of Object.keys(globals)) Reflect.deleteProperty(globalThis, name)
  })
  const calls: unknown[] = []
  const menu = new Menu()
  const hooks = {
    install: new EventTarget(),
    draft: () => calls.push('draft'),
    queue: (...args: unknown[]) => calls.push(args),
    resume: () => calls.push('resume'),
  }
  const sound = { observeActivation() {}, effects: { play() {} } }
  const home = new Home(
    ...([menu, {}, {}, sound, {}, hooks] as unknown as ConstructorParameters<typeof Home>),
  )
  menu.click('draft')
  menu.click('queue-aram')
  menu.click('party-aram')
  home.reconnect(true)
  home.reconnect(true)
  assert.equal(banner.match(/data-queue-resume/g)?.length, 1)
  menu.click('resume')
  home.reconnect(false)
  assert.equal(banner, '')
  menu.click('resume')
  Reflect.deleteProperty(hooks, 'queue')
  menu.click('draft')
  assert.deepEqual(calls, [['ranked'], ['aram'], ['aram', true], 'resume', 'draft'])
})
