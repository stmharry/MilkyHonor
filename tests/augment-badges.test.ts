import assert from 'node:assert/strict'
import test from 'node:test'
import { tr } from '../src/i18n.ts'
import { augments, type Augment } from '../src/sim/augments.ts'
import { heroes } from '../src/sim/heroes.ts'
import type { Lang, Unit } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'
import { paintLoadout, paintStacks } from '../src/ui/bridge-art.ts'
import { statText } from '../src/ui/stat-text.ts'

class ElementStub {
  ownerDocument = { createElement: (): ElementStub => new ElementStub() }
  dataset: Record<string, string> = {}
  attributes: Record<string, string> = {}
  style = { setProperty() {} }
  children: ElementStub[] = []
  parent?: ElementStub
  className = ''
  innerHTML = ''
  title = ''
  textContent = ''
  writes = 0
  setAttribute(name: string, value: string) {
    this.attributes[name] = value
    this.writes++
  }
  replaceChildren() {
    this.children = []
  }
  insertBefore(node: ElementStub, next: ElementStub | null) {
    node.remove()
    node.parent = this
    this.children.splice(next ? this.children.indexOf(next) : this.children.length, 0, node)
  }
  append(...nodes: ElementStub[]) {
    for (const node of nodes) this.insertBefore(node, null)
  }
  remove() {
    if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1)
    this.parent = undefined
  }
}

function player(...cards: Augment[]) {
  const u = unit(1, 'hero', 0, { x: 0, z: 0 })
  u.hero = 'frog'
  u.level = 15
  u.hats = 1
  u.augments = cards
  return u
}

function row(u: Unit, paint = paintLoadout) {
  const node = new ElementStub()
  const update = (l: Lang = 'en') => paint(node as unknown as HTMLElement, u, l)
  update()
  return { node, update }
}

test('public loadouts update only the affected card and keep descriptions in every locale', () => {
  const u = player('tankEngine', 'evil', 'goose')
  u.augmentStacks = { evil: 24, tankEngine: 11 }
  const { node, update } = row(u)
  const [caps, tank, evil, goose] = node.children
  assert.equal(node.dataset.kit, '1|tankEngine,evil,goose')
  assert.match(node.title, /×11 · \+495 HP · \+16\.5% size/)
  assert.match(node.attributes['aria-label'], /×24 · \+72 AP/)
  assert.equal(goose.children.length, 0)
  assert.ok(goose.title.includes(tr('en', augments.goose.desc)))
  const counter = evil.children[0]
  assert.equal(counter.className, 'ma-stack')
  assert.equal(counter.textContent, '×24')
  const writes = [node.writes, tank.writes, evil.writes]
  update()
  assert.deepEqual([node.writes, tank.writes, evil.writes], writes)
  u.augmentStacks.evil = 25
  u.hats = 2
  update()
  assert.equal(node.children[2], evil)
  assert.equal(tank.writes, writes[1])
  assert.equal(evil.children[0], counter)
  assert.equal(counter.textContent, '×25')
  assert.equal(caps.children[0].textContent, '×2')
  for (const [l, gain] of [
    ['tw', '法強 +75'],
    ['cn', '法强 +75'],
    ['en', '+75 AP'],
  ] as const) {
    update(l)
    assert.ok(evil.title.includes(gain))
    assert.ok(evil.title.includes(tr(l, augments.evil.desc)))
    assert.equal(evil.title, evil.attributes['aria-label'])
    assert.ok(node.title.includes(gain))
  }
})

test('HUD shows positive owned stacks in draft order and removes expired bonuses on both rows', () => {
  const u = player('deft', 'goose', 'evil')
  u.augmentStacks = { evil: 1, curse: 7, goose: 5 }
  const live = row(u, paintStacks)
  const board = row(u)
  const ids = () => live.node.children.map((c) => c.dataset.card)
  assert.deepEqual(ids(), ['evil'])
  const evil = live.node.children[0]
  u.augmentStacks.deft = 10
  live.update()
  board.update()
  assert.deepEqual(ids(), ['deft', 'evil'])
  assert.equal(live.node.children[1], evil)
  assert.match(live.node.title, /×10 · \+60% attack speed/)
  delete u.augmentStacks.deft
  live.update()
  board.update()
  assert.deepEqual(ids(), ['evil'])
  assert.equal(board.node.children[1].children.length, 0)
  assert.doesNotMatch(board.node.title, /×10/)
  delete u.augmentStacks.evil
  live.update()
  assert.deepEqual(ids(), [])
  u.augmentStacks.deft = 1
  live.update()
  assert.deepEqual(ids(), ['deft'])
  delete u.augments
  live.update()
  assert.equal(live.node.children.length, 0)
  assert.equal(live.node.title, '')
})

test('Windup counts hits and reports uncapped Skill Haste on the HUD, scoreboard and TV', () => {
  const u = player('windup')
  const live = row(u, paintStacks)
  const loadout = row(u)
  assert.equal(live.node.children.length, 0)
  assert.equal(loadout.node.children[1].children.length, 0)
  for (const hits of [1, 137]) {
    u.augmentStacks = { windup: hits }
    for (const l of ['tw', 'en', 'cn'] as const) {
      const gain = l === 'en' ? `+${2 * hits} Skill Haste` : `技能急速 +${2 * hits}`
      const caption = `${tr(l, augments.windup.name)} ×${hits} · ${gain}`
      for (const { node, update } of [live, loadout]) {
        update(l)
        const icon = node.children.at(-1)!
        const counter = icon.children[0]
        assert.equal(counter.textContent, '×' + hits)
        assert.equal(counter.dataset.stat, 'haste')
        assert.ok(icon.attributes['aria-label'].includes(caption))
        assert.ok(node.title.includes(caption))
        assert.ok(statText(node.title).includes(`data-stat="haste">${gain}</span>`))
      }
    }
  }
})

test('stack captions report per-card totals, capped size and the maximum Symphony effects', () => {
  const cases: [Augment, number, string][] = [
    ['slap', 3, '+21.6 AD'],
    ['siege', 2, '+14.4 AD'],
    ['tankEngine', 21, '+945 HP · +30% size'],
    ['siphon', 4, '+8% crit damage'],
    ['scoped', 5, '+20 AD'],
    ['vitality', 3, '+270 HP'],
    ['symphony', 12, '+48% attack speed · +36 AD · +12% omnivamp · +1 range'],
    ['curse', 7, '+14 AD · +21 AP · +126 HP'],
    ['conduit', 3, '147 magic damage/s · Q/E −0.36s'],
  ]
  for (const [id, count, gain] of cases) {
    const u = player(id)
    u.augmentStacks = { [id]: count }
    u.stats.ap = 100
    u.adaptiveStat = 'ad'
    const { node } = row(u, paintStacks)
    assert.ok(node.title.includes('×' + count + ' · ' + gain), node.title)
  }
})

test('equal counts still reflect the current sheet, adaptive stat and Duality split', () => {
  const u = player('mindMatter', 'duality', 'slap', 'tapDancer')
  u.augmentStacks = { mindMatter: 2, duality: 4, slap: 1, tapDancer: 2 }
  u.dualityAttacks = 3
  u.adaptiveStat = 'ap'
  u.stats.mp = 900
  u.stats.speed = heroes.frog.speed + 0.24
  const { node, update } = row(u, paintStacks)
  assert.match(
    node.title,
    /\+30 MP · \+54 HP.*\+6 AD · \+30 AP.*\+12 AP.*\+24 move speed · \+7\.2% attack speed/,
  )
  u.stats.mp += 100
  u.stats.speed += 0.01
  u.adaptiveStat = 'ad'
  u.dualityAttacks = 1
  update()
  assert.match(
    node.title,
    /\+30 MP · \+60 HP.*\+18 AD · \+10 AP.*\+7\.2 AD.*\+24 move speed · \+7\.5% attack speed/,
  )
})
