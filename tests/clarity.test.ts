import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test, { type TestContext } from 'node:test'
import type { Bridge } from '../src/bridge.ts'
import { heroes } from '../src/sim/heroes.ts'
import type { Frame, Lang, Team } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'
import { BridgeDraft } from '../src/ui/hud/bridge-draft.ts'
import { Minimap } from '../src/ui/hud/minimap.ts'
import { scoreboard, bindScores } from '../src/ui/hud/panels.ts'

const require = createRequire(import.meta.url)
require.extensions['.css'] = () => {}
const { Clarity }: typeof import('../src/ui/hud/clarity.ts') = require('../src/ui/hud/clarity.ts')
const { prefs }: typeof import('../src/prefs.ts') = require('../src/prefs.ts')
delete require.extensions['.css']

class ElementStub extends EventTarget {
  hidden = true
  className = ''
  parentElement?: ElementStub
  dataset: Record<string, string> = {}
  attributes: Record<string, string> = {}
  children: ElementStub[] = []
  nodes = new Map<string, ElementStub>()
  classList = { toggle() {} }
  styles = new Map<string, string>()
  style = { setProperty: (key: string, value: string) => this.styles.set(key, value) }
  innerHTML = ''
  textContent = ''
  scrollTop = 0
  querySelector(key: string): ElementStub {
    const child = this.children.find((node) => '.' + node.className === key)
    if (child) return child
    if (!this.nodes.has(key)) this.nodes.set(key, new ElementStub())
    return this.nodes.get(key)!
  }
  insertBefore(node: ElementStub, reference?: ElementStub) {
    node.remove()
    node.parentElement = this
    const index = reference ? this.children.indexOf(reference) : this.children.length
    assert.ok(index >= 0)
    this.children.splice(index, 0, node)
  }
  append(...nodes: ElementStub[]) {
    for (const node of nodes) this.insertBefore(node)
  }
  before(node: ElementStub) {
    this.parentElement?.insertBefore(node, this)
  }
  setAttribute(name: string, value: string) {
    this.attributes[name] = value
  }
  remove() {
    const siblings = this.parentElement?.children
    if (siblings) siblings.splice(siblings.indexOf(this), 1)
    this.parentElement = undefined
  }
}

function setup(t: TestContext, lang: Lang = 'en', online = false) {
  const doc = { hidden: false, createElement: () => new ElementStub() }
  const saved = prefs.showFps
  Object.assign(globalThis, { document: doc })
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'document')
    prefs.showFps = saved
  })
  const me = unit(1, 'hero', 1, { x: 10, z: 20 })
  const ally = unit(2, 'hero', 1, { x: 20, z: 30 })
  const enemy = unit(3, 'hero', 0, { x: 30, z: 40 })
  me.hero = 'frog'
  ally.hero = 'dog'
  enemy.hero = 'cat'
  enemy.name = '<img src=x onerror="attack()">&'
  const f = { time: 10, mode: 'classic', roster: [me, ally, enemy], kills: [0, 0] } as Frame
  const b = {
    team: 1,
    id: 1,
    lang,
    online,
    me: () => me,
    frame: () => f,
    blocked: () => false,
    portrait: (id: string) => '/' + id,
  } as unknown as Bridge
  const root = new ElementStub()
  root.className = 'mh-root'
  const shade = new ElementStub()
  shade.className = 'mh-shade'
  root.append(shade)
  const hud = new Clarity(root as unknown as HTMLElement, b)
  t.after(() => hud.dispose())
  const shell = root.querySelector('.mh-recap')
  return {
    doc,
    shade,
    me,
    ally,
    enemy,
    b,
    f,
    hud,
    root,
    shell,
    toggle: shell.querySelector('button'),
    panel: shell.querySelector('[data-recap]'),
  }
}

test('online RTT changes live on one frame, including missing samples and both thresholds', (t) => {
  const { hud, root, b, f, shade } = setup(t, 'en', true)
  const [pill] = root.children
  assert.equal(pill.dataset.telemetry, '')
  const [badge, reconnect] = pill.children
  assert.ok(reconnect.hidden)
  assert.equal(pill.children.length, 2)
  assert.equal(badge.dataset.rtt, 'unknown')
  assert.equal(badge.textContent, '— ms')
  for (const [rttMs, value, status] of [
    [0, '0 ms', 'green'],
    [39, '39 ms', 'green'],
    [40, '40 ms', 'yellow'],
    [100, '100 ms', 'yellow'],
    [100.8, '101 ms', 'red'],
    [undefined, '— ms', 'unknown'],
    [NaN, '— ms', 'unknown'],
  ] as const) {
    Object.assign(b, { rttMs })
    hud.update(f)
    assert.equal(badge.textContent, value)
    assert.equal(badge.dataset.rtt, status)
  }
  hud.dispose()
  assert.deepEqual(root.children, [shade])
})

for (const online of [false, true]) {
  test(`ARAM ${online ? 'online' : 'solo'} keeps one telemetry pill outside the death recap stage`, (t) => {
    const { hud, root, shell, shade, doc, b, f, me, toggle } = setup(t, 'en', online)
    prefs.showFps = true
    b.mode = f.mode = 'aram'
    me.hp = 0
    me.deadUntil = f.time + 10
    me.recap = { at: f.time, total: 50, rows: [{ source: 9, kind: 'tower', via: 'tower', amount: 50 }] }
    new BridgeDraft(root as unknown as HTMLElement, b, hud)
    const stage = root.querySelector('.ma-stage')
    assert.equal(shell.parentElement, stage)

    function checkBadge() {
      hud.update(f)
      assert.ok(!toggle.hidden)
      assert.ok(!stage.children.some((node) => 'fps' in node.dataset || 'telemetry' in node.dataset))
      const pills = root.children.filter((node) => 'telemetry' in node.dataset)
      assert.equal(pills.length, 1)
      const [pill] = pills
      assert.ok(root.children.indexOf(pill) < root.children.indexOf(shade))
      assert.deepEqual(
        pill.children.flatMap((node) => Object.keys(node.dataset)),
        online ? ['rtt', 'reconnecting', 'fps'] : ['fps'],
      )
      const fps = pill.children.at(-1)!
      assert.match(fps.textContent, /^(?:—|\d+) FPS$/)
      return fps
    }
    const first = checkBadge()
    doc.hidden = true
    hud.update(f)
    assert.equal(first.parentElement, undefined)
    doc.hidden = false
    assert.notEqual(checkBadge(), first)
    prefs.showFps = false
    hud.update(f)
    assert.equal(root.children.some((node) => 'telemetry' in node.dataset), online)
  })
}

for (const [lang, title, basic, skill, tower] of [
  ['en', 'Death recap', 'Basic attack', 'Skill', 'Tower'],
  ['tw', '死亡回顧', '普攻', '技能', '防禦塔'],
  ['cn', '死亡回顾', '普攻', '技能', '防御塔'],
] as const) {
  test(`${lang} recap uses the personal totals, escapes names and closes on respawn`, (t) => {
    const { me, hud, root, shell, f, toggle, panel } = setup(t, lang)
    assert.ok(!root.children.some((node) => 'telemetry' in node.dataset))
    assert.ok(shell.innerHTML.includes(title) && shell.innerHTML.includes('8s'))
    assert.match(shell.innerHTML, /data-recap-toggle[^>]*hidden/)
    me.recap = {
      at: 9,
      total: 400,
      rows: [
        { source: 3, kind: 'hero', hero: 'cat', via: 'basic', amount: 200 },
        { source: 3, kind: 'hero', hero: 'cat', via: 'skill', amount: 150, slot: 0 },
        { source: 9, kind: 'tower', via: 'tower', amount: 50 },
      ],
    }
    hud.update(f)
    assert.ok(toggle.hidden)
    me.hp = 0
    me.deadUntil = 20
    hud.update(f)
    assert.ok(!toggle.hidden && panel.hidden)
    const click = () => toggle.dispatchEvent(new Event('click'))
    click()
    assert.equal(toggle.attributes['aria-expanded'], 'true')
    assert.equal(toggle.querySelector('b').textContent, '400')
    assert.ok(!panel.hidden)
    const html = panel.innerHTML
    assert.ok(
      [basic, skill, tower, 'src="/cat"', '--share:37.5%', '38%', '50%'].every((s) => html.includes(s)),
    )
    assert.ok(html.includes(heroes.cat.skills[0].name[lang === 'tw' ? 0 : lang === 'en' ? 1 : 2]))
    assert.match(html, /&lt;img src=x onerror=&quot;attack\(\)&quot;&gt;&amp;/)
    assert.doesNotMatch(html, /<img src=x/)
    panel.scrollTop = 40
    me.recap = structuredClone(me.recap)
    hud.update(f)
    assert.equal(panel.scrollTop, 40)
    click()
    assert.ok(panel.hidden)
    click()
    hud.release()
    assert.equal(toggle.attributes['aria-expanded'], 'false')
    click()
    f.time = 20
    hud.update(f)
    assert.ok(toggle.hidden && panel.hidden)
  })
}

test('scoreboard keeps allies on the left for red and updates only allied readiness', (t) => {
  const { me, ally, enemy, b, f } = setup(t)
  ally.cd[2] = 4
  const [ours, theirs] = scoreboard(b).split('</section>')
  assert.equal(ours.match(/data-ult-ready/g)?.length, 2)
  assert.equal(ours.match(/data-ult-ready[^>]*hidden/g)?.length, 1)
  assert.doesNotMatch(theirs, /data-ult-ready/)
  const panel = new ElementStub()
  const hidden = (id: number) =>
    panel.querySelector(`[data-player="${id}"]`).querySelector('[data-ult-ready]').hidden
  const render = bindScores(panel as unknown as HTMLElement, b)
  const update = () => render(f)
  const share = (metric: string) =>
    panel.querySelector(`[data-balance="${metric}"]`).styles.get('--share')
  me.score.earned = ally.score.earned = enemy.score.earned = 0
  update()
  assert.deepEqual([hidden(1), hidden(2)], [false, true])
  assert.equal(share('kills'), '0.00%')
  assert.equal(share('earned'), '0.00%')
  f.kills = [1, 3]
  me.score.earned = 100
  ally.score.earned = 100
  enemy.score.earned = 400
  me.cd[2] = 0.05
  ally.cd[2] = -0.01
  update()
  assert.deepEqual([hidden(1), hidden(2)], [true, false])
  assert.equal(share('kills'), '75.00%')
  assert.equal(share('earned'), '33.33%')
})

for (const team of [0, 1] as Team[]) {
  test(`team ${team} minimap paints ready dots on the upper right, even before portraits load`, (t) => {
    const { me, ally, enemy, b } = setup(t)
    b.team = me.team = ally.team = team
    enemy.team = team === 0 ? 1 : 0
    b.portrait = () => ''
    const dots: number[][] = []
    let point: number[]
    const c = {
      fillStyle: '',
      beginPath() {},
      stroke() {},
      save() {},
      restore() {},
      rotate() {},
      translate() {},
      moveTo() {},
      lineTo() {},
      arc(x: number, z: number) {
        point = [x, z]
      },
      fill() {
        if (this.fillStyle === '#67ff92') dots.push(point)
      },
    }
    const map = Object.create(Minimap.prototype) as Minimap
    Object.assign(map, { b, c, photos: new Map() })
    for (const u of [me, ally, enemy]) map['hero'](u)
    assert.equal(dots.length, 2)
    for (const [i, u] of [me, ally].entries()) {
      const [x, z] = dots[i]
      assert.ok(team ? x < u.x && z > u.z : x > u.x && z < u.z)
      u.cd[2] = 1
      map['hero'](u)
    }
    assert.equal(dots.length, 2)
  })
}
