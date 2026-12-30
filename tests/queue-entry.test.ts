import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'
import type { Options } from '../src/sim/types.ts'

const require = createRequire(import.meta.url)
require.extensions['.css'] = () => {}
Object.assign(globalThis, { __VERSION__: 'test' })
const { Home }: typeof import('../src/ui/home.ts') = require('../src/ui/home.ts')
const {
  battlefield,
  defaultPlayMode,
  entries,
  rankInfo,
}: typeof import('../src/ui/battlefields.ts') = require('../src/ui/battlefields.ts')
const { prefs }: typeof import('../src/prefs.ts') = require('../src/prefs.ts')
Reflect.deleteProperty(globalThis, '__VERSION__')
delete require.extensions['.css']

test('only connected ARAM offers Online and defaults to Find Match', () => {
  for (const [lang, online, solo, custom, find, party, play, create] of [
    ['tw', '線上配對', '單人 AI', '自訂房間', '開始配對', '組隊', '開始對戰', '建立房間'],
    ['en', 'Online', 'Solo', 'Custom', 'Find Match', 'Party', 'Play', 'Create Room'],
    ['cn', '在线匹配', '单人 AI', '自定义房间', '开始匹配', '组队', '开始对战', '创建房间'],
  ] as const) {
    prefs.lang = lang
    prefs.mode = 'aram'
    const hub = battlefield('farm', true)
    assert.match(hub, /class="ui-segmented" role="group"/)
    assert.match(hub, /data-play-mode="online" aria-pressed="true"/)
    assert.match(hub, /class="ui-btn--secondary" data-act="party-aram"/)
    assert.match(hub, /class="launch ui-btn--hero" data-act="queue-aram"/)
    assert.equal(hub.match(/ui-btn--hero/g)?.length, 1)
    assert.doesNotMatch(hub, /name="difficulty"|data-act="(play|practice|create|rooms)"/)
    assert.match(hub, /class="hub-roll"/)
    assert.match(hub, /name="spell"/)
    for (const label of [online, solo, custom, find, party]) assert.ok(hub.includes('>' + label + '<'))
    assert.ok(battlefield('farm', true, 'solo').includes('>' + play + '<'))
    assert.ok(battlefield('farm', true, 'custom').includes('>' + create + '<'))
  }
})

test('Solo and Custom retain setup on every map with and without matchmaking', () => {
  for (const mode of ['classic', 'duel', 'aram'] as const) {
    prefs.mode = mode
    for (const queue of [false, true]) {
      const online = mode === 'aram' && queue
      assert.equal(defaultPlayMode(mode, queue), online ? 'online' : 'solo')
      if (!online) {
        const hub = battlefield('farm', queue)
        assert.match(hub, /data-play-mode="solo" aria-pressed="true"/)
        assert.doesNotMatch(hub, /data-play-mode="online"|(?:queue|party)-aram/)
        assert.equal(battlefield('farm', queue, 'online'), hub)
      }
      for (const [choice, action] of [['solo', 'play'], ['custom', 'create']] as const) {
        const hub = battlefield('farm', queue, choice)
        const pressed = [...hub.matchAll(/data-play-mode="(\w+)" aria-pressed="true"/g)]
        assert.deepEqual(pressed.map((m) => m[1]), [choice])
        assert.equal(hub.includes('data-play-mode="online"'), online)
        assert.equal(hub.match(/ui-btn--hero/g)?.length, 1)
        assert.ok(hub.includes(`class="launch ui-btn--hero" data-act="${action}"`))
        const actions = [...hub.matchAll(/data-act="([^"]+)"/g)].map((m) => m[1])
        assert.deepEqual(
          actions,
          mode === 'duel' && choice === 'solo' ? ['home', 'practice', 'play'] : ['home', action],
        )
        assert.match(hub, /name="difficulty"/)
        assert.match(hub, /name="spell"/)
        assert.equal(hub.includes('name="lane"'), mode === 'classic')
        assert.equal(hub.includes('name="duel-hero"'), mode === 'duel')
        assert.equal(hub.includes('name="opponent"'), mode === 'duel')
        assert.equal(hub.includes('data-meta="prep"'), mode !== 'aram')
        assert.equal(hub.includes('class="hub-roll"'), mode === 'aram')
      }
    }
  }
})

test('Practice Sandbox is a localized secondary action beside Play, off the Home screen', () => {
  prefs.mode = 'duel'
  for (const [lang, label] of [['tw', '訓練營'], ['en', 'Practice Sandbox'], ['cn', '训练营']] as const) {
    prefs.lang = lang
    assert.doesNotMatch(entries(rankInfo()), /data-act="practice"/)
    const hub = battlefield('mid')
    assert.match(hub, /class="ui-btn--secondary" data-act="practice"/)
    assert.ok(hub.includes('>' + label + '</button>'))
  }
})

test('the Ranked card uses the season tier and protection, including zero, and never substitutes a practice record', () => {
  prefs.lang = 'en'
  const online = entries(rankInfo({ stars: 28, protection: 0 }))
  assert.match(online, /Starlight 3★/)
  assert.match(online, /Star protection 0\/100/)
  assert.match(online, /width:0%/)
  const guest = entries(rankInfo())
  assert.match(guest, /Sign in for Season 1/)
  assert.match(guest, /data-unranked/)
  assert.doesNotMatch(guest, /★|rank-protection/)
  const active = entries(rankInfo({ stars: 28, protection: 64 }, true))
  assert.match(active, /data-act="draft" disabled/)
  assert.match(active, /Rejoin active match/)
})

test('Home routes Duel practice, Ranked, direct ARAM, party and active reconnect independently', (t) => {
  let banner = ''
  const ranked = { disabled: false, setAttribute() {}, querySelector: () => null }
  const book = {
    querySelector: (selector: string) =>
      selector === '.entry-rank' ? ranked : banner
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
  const profile = { loadout: () => ({ build: ['boots'] }) }
  const hooks = {
    install: new EventTarget(),
    practice: (o: Options) => calls.push([o.mode, o.players[0].build, o.opponent]),
    draft: () => calls.push('draft'),
    queue: (...args: unknown[]) => calls.push(args),
    resume: () => calls.push('resume'),
  }
  const sound = { observeActivation() {}, effects: { play() {} } }
  const home = new Home(
    ...([menu, {}, {}, sound, profile, hooks] as unknown as ConstructorParameters<typeof Home>),
  )
  prefs.mode = 'duel'
  prefs.duelOpponent = 'cat'
  menu.click('practice')
  assert.deepEqual(calls.pop(), ['duel', ['boots'], 'cat'])
  prefs.mode = 'classic'
  menu.click('practice')
  menu.click('draft')
  menu.click('queue-aram')
  menu.click('party-aram')
  home.reconnect(true)
  home.reconnect(true)
  assert.equal(banner.match(/data-queue-resume/g)?.length, 1)
  assert.equal(ranked.disabled, true)
  menu.click('draft')
  menu.click('resume')
  home.reconnect(false)
  assert.equal(ranked.disabled, false)
  assert.equal(banner, '')
  menu.click('resume')
  Reflect.deleteProperty(hooks, 'queue')
  menu.click('draft')
  assert.deepEqual(calls, [['ranked'], ['aram'], ['aram', true], 'resume', 'draft'])
})
