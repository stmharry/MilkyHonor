import assert from 'node:assert/strict'
import test from 'node:test'
import type { Bridge } from '../src/bridge.ts'
import { arenas } from '../src/sim/maps.ts'
import type { Frame, GameEvent } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'
import { announcements, objectives } from '../src/ui/hud/events.ts'
import { clock, escapeText } from '../src/ui/hud/markup.ts'
import { mapPoint } from '../src/ui/hud/minimap.ts'
import { scoreboard, skills } from '../src/ui/hud/panels.ts'
import { Shop } from '../src/ui/hud/shop.ts'

test('map drag turns with the team in both arenas and clamps outside the captured canvas', () => {
  for (const a of Object.values(arenas)) {
    assert.deepEqual(mapPoint(a, 0, 0.25, 0.75), { x: a.width / 4, z: a.height * 0.75 })
    assert.deepEqual(mapPoint(a, 1, 0.75, 0.25), mapPoint(a, 0, 0.25, 0.75))
    assert.deepEqual(mapPoint(a, 1, -0.4, 1.02), { x: a.width, z: 0 })
    assert.deepEqual(mapPoint(a, 0, 1.4, -0.02), { x: a.width, z: 0 })
  }
})

test('a single kill can announce a combo, streak and team wipe in sequence', () => {
  const e: GameEvent = { id: 3, type: 'kill', time: 9, team: 1, target: 2, source: 1, x: 10, z: 5 }
  const calls = [
    ...announcements({ ...e, first: true }),
    ...[2, 3, 4].flatMap((multi) => announcements({ ...e, multi })),
    ...announcements({ ...e, multi: 5, ace: true, streak: 7 }),
  ]
  assert.deepEqual(
    calls.map(([title]) => title[0]),
    ['一血', '二連擊破', '三連決勝', '四連超凡', '五連絕世', '天下無雙', '團滅'],
  )
  for (const [title, line] of calls)
    for (const word of [...title, ...line]) assert.ok(word && !word.includes('\n'))
  assert.deepEqual(announcements({ ...e, type: 'hit', first: true }), [])
  assert.deepEqual(announcements({ ...e, streak: 8 }), [])
})

test('scoreboard isolates hostile names, localizes hero details and orders allies first', () => {
  const ally = unit(1, 'hero', 1, { x: 10, z: 0 }),
    foe = unit(2, 'hero', 0, { x: -1, z: -1 })
  ally.hero = 'frog'
  foe.hero = 'cat'
  foe.name = '</bdi><img src=x onerror="alert(1)"> &'
  const b = {
    id: 1,
    lang: 'en',
    team: 1,
    me: () => ally,
    frame: () => ({ roster: [foe, ally] }) as Frame,
    portrait: () => 'data:image/png;base64,',
  } as unknown as Bridge
  const html = scoreboard(b)
  assert.ok(html.indexOf('Allies') < html.indexOf('Enemies'))
  assert.ok(!html.includes(foe.name) && html.includes(escapeText(foe.name)))
  foe.id = 'invalid-id' as unknown as number
  assert.ok(!scoreboard(b).includes('invalid-id'))
  assert.match(skills(b), /Passive/)
  assert.equal(clock(60.99), '01:00')
})

test('quick purchase uses the team discount and hides unaffordable items', () => {
  const u = unit(1, 'hero', 0, { x: 0, z: 0 })
  u.hero = 'mouse'
  u.build = ['flippers']
  const f = { roster: [u] } as Frame
  const buttons: HTMLButtonElement[] = []
  const quick = {
    ownerDocument: {
      createElement: () => {
        const span = { textContent: '' }
        return { dataset: {}, querySelector: () => span, setAttribute: () => {} }
      },
    },
    append: (button: HTMLButtonElement) => buttons.push(button),
  } as unknown as HTMLElement
  const shop = new Shop({ lang: 'en' } as Bridge, quick)
  u.gold = 218
  shop.updateQuick(f, u)
  assert.equal(buttons.length, 2)
  const first = buttons[0]
  assert.equal(first.dataset.buy, 'flippers')
  assert.equal(first.querySelector('span')!.textContent, '218')
  assert.equal(first.hidden, false)
  assert.equal(buttons[1].hidden, true)
  u.gold = 217
  shop.updateQuick(f, u)
  assert.equal(first.hidden, true)
  assert.equal(first.dataset.buy, undefined)
  u.gold = 500
  shop.updateQuick(f, u)
  assert.equal(buttons[0], first)
  assert.equal(first.hidden, false)
  assert.equal(buttons.length, 2)
})

test('objective deadlines use match time and keep unseen boss status unknown', () => {
  const intel = {
    mode: 'classic',
    time: 35.2,
    units: [],
    runes: [18, 47, 95],
    vanguard: [0, 100],
    tyrant: [0, 0],
  } as unknown as Frame
  const timers = objectives(intel, 'en')
  assert.match(timers[0], /mh-side-1.*Overlord \+01:05/)
  assert.equal(timers[1], 'Tyrant —')
  assert.equal(timers[2], 'Rune 00:12')
  assert.deepEqual(objectives({ ...intel, mode: 'duel', runes: [2] }, 'tw'), ['符文 就緒'])
})
