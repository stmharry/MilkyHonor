import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import type { Bridge } from '../src/bridge.ts'
import { deal } from '../src/sim/augments.ts'
import { arenas } from '../src/sim/maps.ts'
import { ARAM_FIRST_SHRINE, ARAM_SHRINE_COOLDOWN, openingGate } from '../src/sim/rules.ts'
import type { Frame, Input } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'
import { commands, keys, padButtons } from '../src/ui/control/input.ts'
import type { PadFrame } from '../src/ui/control/pad-driver.ts'
import { BridgeDraft } from '../src/ui/hud/bridge-draft.ts'
import { objectives } from '../src/ui/hud/events.ts'
import { mapPoint } from '../src/ui/hud/minimap.ts'
import { scoreboard, skills } from '../src/ui/hud/panels.ts'
import { Shop } from '../src/ui/hud/shop.ts'

const arena = arenas.aram

test('shrine row tracks availability and the soonest refill in match time', () => {
  assert.equal(openingGate('aram'), 7)
  const f = { mode: 'aram', time: 0, runes: arena.runes.map(() => ARAM_FIRST_SHRINE) } as Frame
  assert.deepEqual(objectives(f, 'en'), ['Shrines 0/4 · 18s'])
  f.time = 18
  assert.deepEqual(objectives(f, 'tw'), ['治療祭壇 4/4'])
  f.runes[1] = f.time + ARAM_SHRINE_COOLDOWN
  f.runes[2] = f.time + ARAM_SHRINE_COOLDOWN + 5
  f.time += 0.5
  assert.deepEqual(objectives(f, 'cn'), ['治疗祭坛 2/4 · 32s'])
  f.time = 50
  assert.deepEqual(objectives(f, 'en'), ['Shrines 3/4 · 5s'])
  for (const p of arena.runes) {
    const red = mapPoint(arena, 1, 1 - p.x / 96, 1 - p.z / 32)
    assert.ok(Math.hypot(red.x - p.x, red.z - p.z) < 1e-6)
  }
})

test('ARAM keeps heal and spell and removes recall from the deck and input bindings', () => {
  const aram = commands('aram')
  assert.ok(aram.includes('heal') && aram.includes('spell'))
  assert.ok(!aram.some((key) => keys[key] === 'KeyB' || key === padButtons[14]))
  for (const mode of ['classic', 'duel'] as const) {
    assert.ok(commands(mode).includes('recall'))
    assert.deepEqual(
      commands(mode).filter((key) => key !== 'recall'),
      aram,
    )
  }
})

function seat() {
  const u = unit(1, 'hero', 0, arena.bases[0], 'jungle')
  u.hero = 'cat'
  u.gold = 1000
  u.items = ['knife']
  u.build = ['flippers']
  const f = { mode: 'aram', roster: [u], events: [] } as unknown as Frame
  const sent: Input[] = []
  const b = {
    arena,
    mode: f.mode,
    team: 0,
    id: u.id,
    lang: 'en',
    me: () => u,
    frame: () => f,
    send: (input: Input) => sent.push(input),
    sound() {},
    portrait: () => '',
  } as unknown as Bridge
  return { u, f, b, sent }
}

test('scoreboard conceals seat labels and the skills panel explains healing', () => {
  const { b } = seat()
  assert.doesNotMatch(scoreboard(b), /Jungle/)
  assert.match(skills(b), /No recall.*18s.*32s/)
  for (const lang of ['tw', 'cn'] as const) {
    b.lang = lang
    assert.doesNotMatch(scoreboard(b), /打野/)
    assert.match(skills(b), /回城.*18.*32/)
  }
})

// Keep the same nodes across snapshots to exercise the shop's render caches.
function element() {
  return Object.assign(new EventTarget(), {
    dataset: {},
    classList: { toggle() {} },
    setAttribute() {},
    querySelector: element,
    querySelectorAll: () => [],
  }) as unknown as HTMLButtonElement
}

function draftSeat(t: TestContext) {
  const { b, u, f, sent } = seat()
  u.rerolls = 2
  f.winner = null
  const sounds: string[] = []
  const menus = { shop: false }
  b.sound = (id) => sounds.push(id)
  b.blocked = b.shopOpen = () => menus.shop
  const recap = {
    expanded: false,
    release() {
      this.expanded = false
    },
  }
  const flags = new Set<string>()
  const label = element()
  const reroll = Object.assign(element(), {
    querySelector: (selector: string) => (selector === 'b' ? label : element()),
    toggleAttribute(name: string, on: boolean) {
      if (on) flags.add(name)
      else flags.delete(name)
    },
  })
  const root = Object.assign(element(), {
    querySelector: (selector: string) => (selector === '[data-reroll]' ? reroll : element()),
    toggleAttribute(name: string, on: boolean) {
      if (on) flags.add(name)
      else flags.delete(name)
      return on
    },
  })
  const stage = Object.assign(element(), { append() {}, toggleAttribute() {} })
  const host = Object.assign(element(), { insertBefore() {} })
  const document = { createElement: (tag: string) => (tag === 'section' ? root : stage) }
  Object.assign(globalThis, { document, Element: class {} })
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'document')
    Reflect.deleteProperty(globalThis, 'Element')
  })
  const draft = new BridgeDraft(host, b, recap)
  function update(time: number, signals = false) {
    f.time = time
    draft.update(signals)
    return root.hidden ? 'hidden' : flags.has('data-folded') ? 'folded' : 'open'
  }
  function offer(round = 0) {
    u.offer = deal(42, u.id, round)
    u.level = u.offer.level
  }
  function redraw() {
    const hand = u.offer!
    u.offer = { ...hand, roll: (hand.roll ?? 0) + 1, choices: [...hand.choices].reverse() }
    u.rerolls = u.rerolls! - 1
  }
  function key(key: string, repeat = false) {
    return draft.keydown({ key, repeat } as KeyboardEvent)
  }
  return { b, u, update, offer, redraw, draft, menus, recap, flags, sounds, sent, reroll, label, key, root }
}

test('compact haste cards show distinct sigils and localized, colored gains and refunds', (t) => {
  const { b, u, offer, update, root } = draftSeat(t)
  for (const lang of ['tw', 'en', 'cn'] as const) {
    b.lang = lang
    const paths = new Set<string>()
    for (const round of [1, 3]) {
      offer(round)
      u.offer!.choices =
        round === 1 ? ['windup', 'axiomSurge', 'micro'] : ['overclock', 'mysticPunch', 'eureka']
      assert.equal(update(1), 'open')
      const highlights = [...root.innerHTML.matchAll(/<small>(.*?)<\/small>/g)].map((m) => m[1])
      const gains = round === 1 ? [['+2'], ['+60', '−10']] : [['+40', '−1'], ['1.25'], ['+1']]
      for (const [i, values] of gains.entries()) {
        const tones = [...highlights[i].matchAll(/data-stat="haste">([^<]+)</g)].map((m) => m[1]).join(' ')
        for (const value of values) assert.ok(tones.includes(value), highlights[i])
        assert.match(tones, { tw: /急速|冷卻/, en: /haste|CD/, cn: /急速|冷却/ }[lang])
      }
      if (round === 3) {
        assert.match(highlights[2], /data-stat="ap">4 (AP|法強|法强)</)
        assert.doesNotMatch(highlights[1], /18%/)
      }
      for (const [, path] of root.innerHTML.matchAll(/class="ma-sigil"[^>]*><path d="(M[^"]+)"/g)) {
        paths.add(path)
      }
    }
    assert.equal(paths.size, 6)
  }
})

test('death opens a pending hand and respawn keeps the same cards selectable without another cue', (t) => {
  const { u, update, offer, draft, flags, sounds, sent } = draftSeat(t)
  offer()
  assert.equal(update(30), 'folded')
  u.hp = 0
  u.deadUntil = 40
  assert.equal(update(32), 'open')
  assert.ok(flags.has('data-dead'))
  u.hp = 1000
  u.deadUntil = 0
  assert.equal(update(40), 'open')
  assert.ok(!flags.has('data-dead'))
  u.x += 8
  assert.equal(update(60), 'open')
  draft.activate({ augment: '1' })
  draft.activate({ augment: '2' })
  assert.deepEqual(sent, [{ action: { type: 'augment', level: 3, roll: 0, slot: 1 } }])
  assert.deepEqual(sounds, ['draw', 'click'])
})

test('leveling while dead releases recap once and respects folding until a new death or hand', (t) => {
  const { u, update, offer, recap, draft } = draftSeat(t)
  u.hp = 0
  u.deadUntil = 40
  assert.equal(update(32), 'hidden')
  recap.expanded = true
  offer()
  assert.equal(update(33), 'open')
  assert.equal(recap.expanded, false)
  draft.activate({ foldHand: '' })
  assert.equal(update(34), 'folded')
  u.hp = 1000
  u.deadUntil = 0
  assert.equal(update(40), 'folded')
  u.hp = 0
  u.deadUntil = 60
  assert.equal(update(50), 'open')
  recap.expanded = true
  assert.equal(update(51), 'hidden')
  recap.expanded = false
  assert.equal(update(52), 'folded')
  u.augments = [u.offer!.choices[0]]
  offer(1)
  assert.equal(update(53), 'open')
})

test('offers on the first life auto-open only before the ARAM gate releases', (t) => {
  const { u, update, offer } = draftSeat(t)
  offer()
  assert.equal(update(openingGate('aram') - 0.05), 'open')
  u.augments = [u.offer!.choices[0]]
  offer(1)
  assert.equal(update(openingGate('aram')), 'folded')
})

for (const [elapsed, offset, leftBase, expected] of [
  [0.05, 8, true, 'open'],
  [5.95, 8, true, 'open'],
  [6, 8, true, 'folded'],
  [20, 0, false, 'open'],
  [20, 8, false, 'folded'],
  [20, 0, true, 'folded'],
] as const) {
  test(`hand ${elapsed}s after respawn at +${offset}m, left base=${leftBase} is ${expected}`, (t) => {
    const { u, update, offer } = draftSeat(t)
    u.hp = 0
    u.deadUntil = 40
    update(32)
    u.hp = 1000
    u.deadUntil = 0
    update(40)
    u.x += offset
    if (leftBase) u.state.aramLeftBase = 1
    offer()
    assert.equal(update(40 + elapsed), expected)
  })
}

test('signals cover the hand temporarily and opening the shop folds it', (t) => {
  const { u, offer, update, menus, sounds } = draftSeat(t)
  offer()
  assert.equal(update(1), 'open')
  assert.equal(update(2, true), 'hidden')
  assert.equal(update(3), 'open')
  menus.shop = true
  assert.equal(update(4), 'hidden')
  menus.shop = false
  assert.equal(update(5), 'folded')
  menus.shop = true
  assert.equal(update(30), 'hidden')
  u.hp = 0
  u.deadUntil = 40
  assert.equal(update(32), 'hidden')
  menus.shop = false
  assert.equal(update(33), 'open', 'a later death can reopen the hand under the shop')
  assert.deepEqual(sounds, ['draw'])
})

test('reroll sends one revision, rejects stale taps and keeps a manually opened hand open', (t) => {
  const { draft, sent, update, offer, redraw, reroll, label, sounds, key, root } = draftSeat(t)
  offer()
  assert.equal(update(30), 'folded')
  assert.ok(reroll.hidden)
  assert.equal(key('4'), false)
  draft.activate({ reroll: '' })
  assert.equal(sent.length, 0)
  draft.activate({ foldHand: '' })
  assert.equal(reroll.hidden, false)
  assert.equal(label.textContent, 'Reroll (2)')
  assert.match(root.innerHTML, /data-reroll data-hand="3:0".*aria-keyshortcuts="4"/)
  const first = root.innerHTML
  draft.activate({ reroll: '', hand: '3:0' })
  assert.ok(reroll.disabled)
  draft.activate({ reroll: '' })
  key('1')
  assert.deepEqual(sent, [{ action: { type: 'reroll', level: 3, roll: 0 } }])
  update(32) // Allow a retry after a lost response.
  redraw()
  assert.equal(key('4'), false, 'the snapshot advanced ahead of the painted hand')
  assert.equal(update(33), 'open')
  assert.notEqual(root.innerHTML, first)
  assert.equal(label.textContent, 'Reroll (1)')
  assert.equal(reroll.disabled, false)
  draft.activate({ reroll: '', hand: '3:0' })
  draft.activate({ augment: '1', hand: '3:0' })
  assert.equal(key('4', true), true)
  assert.equal(sent.length, 1)
  assert.equal(key('4'), true)
  assert.deepEqual(sent[1], { action: { type: 'reroll', level: 3, roll: 1 } })
  redraw()
  assert.equal(update(34), 'open')
  assert.equal(label.textContent, 'Reroll (0)')
  assert.ok(reroll.disabled)
  key('4')
  draft.activate({ reroll: '' })
  key('3')
  assert.equal(sent.length, 3)
  assert.deepEqual(sent[2], { action: { type: 'augment', level: 3, roll: 2, slot: 2 } })
  assert.deepEqual(sounds, ['draw', 'click', 'click', 'click'])
})

test('a redraw respects folding, recap, shop, signals and the per-match budget', (t) => {
  const { b, u, offer, update, draft, menus, recap, sent, key, redraw, label } = draftSeat(t)
  b.lang = 'tw'
  offer()
  assert.equal(update(1), 'open')
  assert.equal(label.textContent, '重抽 (2)')
  assert.equal(update(2, true), 'hidden')
  assert.equal(key('4'), false)
  update(3)
  menus.shop = true
  draft.activate({ reroll: '' })
  menus.shop = false
  assert.equal(sent.length, 0)
  key('4')
  draft.activate({ foldHand: '' })
  redraw()
  assert.equal(update(4), 'folded')
  u.hp = 0
  assert.equal(update(5), 'open')
  key('4')
  recap.expanded = true
  redraw()
  assert.equal(update(6), 'hidden')
  assert.ok(recap.expanded)
  recap.expanded = false
  assert.equal(update(7), 'folded')
  u.augments = [u.offer!.choices[0]]
  b.lang = 'cn'
  offer(1)
  assert.equal(update(8), 'open')
  assert.equal(label.textContent, '重抽 (0)')
  key('4')
  key('2')
  assert.equal(sent.length, 3)
  assert.deepEqual(sent[2], { action: { type: 'augment', level: 7, roll: 0, slot: 1 } })
})

for (const [layout, ok] of [
  ['pair', 1],
  ['left', 1],
  ['right', 0],
] as const) {
  test(`${layout} controller can reach reroll with Left and confirm once, skipping it when empty`, (t) => {
    const { u, offer, update, draft, flags, sent, redraw } = draftSeat(t)
    function press(button?: number, left = false) {
      const held = new Set(button === undefined ? [] : [button])
      return draft.pad({
        layout,
        held,
        pressed: held,
        left: left && layout !== 'pair' ? { x: -1, y: 0 } : null,
        direction: left ? 'left' : null,
      } as PadFrame)
    }
    u.rerolls = 1
    offer()
    assert.equal(update(30), 'folded')
    assert.equal(press(ok), false)
    press(layout === 'pair' ? 14 : 7, true)
    press()
    assert.ok(!flags.has('data-pointed'))
    press(layout === 'pair' ? 14 : undefined, true)
    assert.ok(flags.has('data-pointed'))
    press()
    press(ok)
    press()
    redraw()
    assert.equal(update(31), 'open')
    press(layout === 'pair' ? 14 : undefined, true)
    assert.ok(!flags.has('data-pointed'))
    press()
    press(ok)
    assert.deepEqual(sent, [
      { action: { type: 'reroll', level: 3, roll: 0 } },
      { action: { type: 'augment', level: 3, roll: 1, slot: 2 } },
    ])
  })
}

test('shop checks the current life on quick buy and sell, and keeps locked preorders', () => {
  const { b, u, f, sent } = seat()
  const buttons: HTMLButtonElement[] = []
  const quick = {
    ownerDocument: { createElement: element },
    append: (button: HTMLButtonElement) => buttons.push(button),
  } as unknown as HTMLElement
  const status = element()
  const shop = new Shop(b, quick, status)
  const trade = element(),
    order = element(),
    rule = element()
  const panel = element()
  const nodes = new Map([
    ['.mh-trade', trade],
    ['.mh-order', order],
    ['.mh-shop-rule', rule],
  ])
  Object.assign(panel, { querySelector: (key: string) => nodes.get(key) ?? element() })
  const paint = () => {
    shop.updateQuick(f, u)
    shop.update(panel)
  }
  shop.open(panel)
  paint()
  assert.equal(buttons[0].dataset.buy, 'flippers')
  assert.equal(trade.disabled, false)
  shop.handle(panel, { slot: '0' })
  assert.equal(trade.dataset.sell, '1')
  // Movement after the paint must invalidate even an enabled button.
  u.x += 8
  shop.buy('flippers')
  shop.handle(panel, { sell: '1' })
  assert.equal(sent.length, 0)
  u.state.aramLeftBase = 1
  u.x = arena.bases[0].x
  paint()
  assert.equal(trade.disabled, true)
  assert.equal(status.dataset.window, 'locked')
  assert.match(rule.textContent!, /death/)
  assert.ok(buttons.every((btn) => btn.hidden && btn.disabled && !btn.dataset.buy))
  shop.handle(panel, { item: 'flippers' })
  assert.equal(trade.disabled, true)
  assert.equal(order.hidden, false)
  shop.handle(panel, { orderToggle: '1' })
  assert.equal(order.textContent, 'Cancel order')
  u.hp = 0
  paint()
  assert.equal(status.dataset.window, 'dead')
  assert.equal(trade.disabled, false)
  assert.equal(buttons[0].dataset.order, 'flippers')
  shop.buy('flippers')
  shop.handle(panel, { slot: '0' })
  shop.handle(panel, { sell: '1' })
  assert.deepEqual(sent, [
    { action: { type: 'buy', item: 'flippers' } },
    { action: { type: 'sell', index: 0 } },
  ])
  u.hp = 1000
  delete u.state.aramLeftBase
  paint()
  assert.equal(status.dataset.window, 'base')
  assert.equal(trade.dataset.sell, '1')
  assert.equal(buttons[0].dataset.order, 'flippers')
  assert.equal(buttons[0].disabled, false)
  f.events.push({
    id: 1,
    source: 1,
    target: 1,
    team: 0,
    type: 'buy',
    amount: 1,
    tag: 'flippers',
    time: 30,
    x: 5,
    z: 16,
  })
  paint()
  assert.equal(buttons[0].dataset.order, undefined)
})

test('market preserves shelf, category rail and detail offsets until the player switches tabs or items', () => {
  const { b, u, sent } = seat()
  u.gold = 15000
  const quick = Object.assign(element(), { ownerDocument: { createElement: element }, append() {} })
  const shop = new Shop(b, quick)
  const panel = element()
  const strip = Object.assign(element(), { scrollLeft: 0, scrollWidth: 740, clientWidth: 350 })
  const shelf = element(),
    details = element(),
    nav = element()
  const nodes = new Map([
    ['.mh-shop-stats', strip],
    ['.mh-shelf', shelf],
    ['.mh-details', details],
    ['nav', nav],
  ])
  Object.assign(panel, { querySelector: (key: string) => nodes.get(key) ?? element() })
  // Model a WebKit scroller losing its position as soon as its children are replaced.
  let rebuilds = 0,
    writes = 0,
    offset = 0
  Object.defineProperties(shelf, {
    innerHTML: {
      set() {
        offset = 0
        rebuilds++
      },
    },
    scrollTop: {
      get() {
        return offset
      },
      set(y) {
        offset = y
        writes++
      },
    },
  })
  shop.open(panel)
  nav.scrollTop = 149
  shop.handle(panel, { group: 'physical' })
  assert.equal(shelf.scrollTop, 0)
  shelf.scrollTop = 165
  const before = { writes, rebuilds }
  shop.handle(panel, { item: 'glaive' })
  details.scrollTop = 43
  const wheel = (ctrlKey: boolean) =>
    Object.assign(new Event('wheel', { cancelable: true }), {
      ctrlKey,
      deltaX: 0,
      deltaY: 32,
      deltaMode: 0,
    })
  assert.equal(strip.dispatchEvent(wheel(true)), true)
  assert.equal(strip.scrollLeft, 0)
  assert.equal(strip.dispatchEvent(wheel(false)), false)
  assert.equal(strip.scrollLeft, 32)
  shop.handle(panel, { orderToggle: '1' })
  assert.equal(details.scrollTop, 43)
  shop.buy('glaive')
  assert.deepEqual(sent.at(-1), { action: { type: 'buy', item: 'glaive' } })
  u.items = ['glaive']
  shop.update(panel)
  assert.equal(strip.scrollLeft, 32)
  u.stats.ad += 1
  shop.update(panel)
  assert.equal(strip.scrollLeft, 32)
  shop.handle(panel, { slot: '0' })
  assert.equal(details.scrollTop, 43)
  shop.handle(panel, { sell: '1' })
  u.items = []
  u.gold++
  shop.update(panel)
  assert.equal(details.scrollTop, 43)
  strip.scrollLeft = 26
  shop.handle(panel, { item: 'axe' })
  assert.equal(details.scrollTop, 0)
  assert.equal(strip.scrollLeft, 0)
  shop.handle(panel, { group: 'physical' })
  assert.equal(shelf.scrollTop, 165)
  assert.deepEqual({ writes, rebuilds }, before, 'same tab never writes scrollTop or replaces buttons')
  shop.handle(panel, { group: 'defense' })
  assert.equal(shelf.scrollTop, 0)
  assert.equal(nav.scrollTop, 149)
  shop.handle(panel, { preset: '0' })
  shelf.scrollTop = 72
  shop.handle(panel, { preset: '0' })
  assert.equal(shelf.scrollTop, 72)
  shop.handle(panel, { preset: '1' })
  assert.equal(shelf.scrollTop, 0)
  // Consuming a shell changes the current plan in place. Restore the old offset.
  u.build = ['shell', 'grip', 'axe']
  const fresh = new Shop(b, quick)
  fresh.open(panel)
  shelf.scrollTop = 39
  const previous = rebuilds
  u.state.shellUses = 2
  fresh.update(panel)
  assert.equal(rebuilds, previous + 1)
  assert.equal(shelf.scrollTop, 39)
})
