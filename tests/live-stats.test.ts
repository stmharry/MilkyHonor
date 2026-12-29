import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import type { Stats } from '../src/sim/types.ts'
import { bindStats, liveStats } from '../src/ui/hud/live-stats.ts'
import type { StatTone } from '../src/ui/stat-icons.ts'

const palette: Record<StatTone, string> = {
  ad: '#ff9642',
  apen: '#ff6e54',
  as: '#ffe156',
  crit: '#ff5e6c',
  vamp: '#f24c7c',
  ap: '#b48cff',
  mpen: '#e08cff',
  hp: '#4ee38a',
  mp: '#4bb8ff',
  armor: '#e8b84b',
  mr: '#4ce2e8',
  haste: '#8fd3ff',
  ms: '#a6f4d8',
  tenacity: '#c5c8e8',
  true: '#fff7e1',
}

function luminance(color: string) {
  const [r, g, b] = color
    .slice(1)
    .match(/../g)!
    .map((hex) => {
      const v = parseInt(hex, 16) / 255
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    })
  return r! * 0.2126 + g! * 0.7152 + b! * 0.0722
}

test('all stat tones use the shared palette and clear AA on both readout surfaces', () => {
  const css = readFileSync('src/ui/system.css', 'utf8')
  const token = (key: string) => css.match(new RegExp('--ui-' + key + ': +([^;]+);'))?.[1]
  for (const [key, hex] of Object.entries(palette)) {
    const value = token('stat-' + key)
    assert.equal(value === 'var(--ui-paper)' ? token('paper') : value, hex, key)
    for (const bg of ['stat-ink', 'well']) {
      const contrast = (luminance(hex) + 0.05) / (luminance(token(bg)!) + 0.05)
      assert(contrast >= 4.5, key + ' on ' + bg + ' ' + contrast)
    }
  }
})

const core = ['ad', 'ap', 'armor', 'mr', 'interval', 'crit', 'haste', 'speed']

test('all three localized sheets share core order and reserve capped secondary stats for Skills', () => {
  for (const l of ['tw', 'en', 'cn'] as const) {
    for (const layout of ['mini', 'info', 'shop'] as const) {
      const html = liveStats(l, layout)
      const stats = [...html.matchAll(/data-live-stat="(\w+)"/g)].map((m) => m[1])
      assert.deepEqual(stats.slice(0, 8), core)
      assert.equal(new Set(stats).size, stats.length)
      assert.equal(stats.length, layout === 'mini' ? 8 : layout === 'info' ? 16 : 19)
      if (layout === 'shop') {
        const title = { tw: 'Q/E 冷卻', en: 'Q/E CD', cn: 'Q/E 冷却' }
        assert(html.includes(`data-stat="haste" data-live-stat="flatCdr" title="${title[l]}"`))
      }
      assert.equal(html.match(/55%/g)?.length ?? 0, layout === 'info' ? 2 : 0)
      assert.equal(html.includes('mh-stat-delta'), layout === 'shop')
      const haste = l === 'en' ? 'Skill Haste' : '技能急速'
      const cell = html.split('data-stat="haste" data-live-stat="haste"')[1]?.split('</div>')[0]
      assert(cell && cell.includes(`title="${haste}"`))
      assert(cell.includes(`<span class="mh-stat-name">${haste}</span>`))
      if (layout === 'info') {
        const title = {
          tw: '技能急速後的固定冷卻縮減',
          en: 'Flat cooldown reduction after Skill Haste',
          cn: '技能急速后的固定冷却缩减',
        }
        const badge = html.split('<div class="mh-stat-extra">')[1].split('</div>')[0]
        assert(badge.includes('data-stat="haste" data-flat-cdr'))
        assert(badge.includes(`title="${title[l]}" hidden`))
      } else assert(!html.includes('data-flat-cdr'))
      assert(!html.includes('undefined'))
      assert(!html.includes('<button'))
    }
  }
})

// Only use the DOM operations supported by a mounted stat row. Count writes
// so a new snapshot with identical numbers cannot disturb a native scroll.
function fixture(key: keyof Stats, shop = true) {
  let writes = 0
  function label() {
    let value = ''
    return {
      get textContent() {
        return value
      },
      set textContent(v: string) {
        value = v
        writes++
      },
    }
  }
  const value = label()
  const flat = Object.assign(label(), { hidden: true })
  const loss = new Set<string>()
  const pill = Object.assign(label(), {
    hidden: true,
    classList: {
      toggle(key: string, on: boolean) {
        if (on) loss.add(key)
        else loss.delete(key)
      },
    },
  })
  const node = {
    dataset: { liveStat: key },
    hidden: !core.includes(key),
    querySelector: (selector: string) => (selector === '.mh-stat-value' ? value : shop ? pill : null),
  }
  return { node, value, flat, pill, loss, writes: () => writes }
}

test('Skills shows uncapped points, rounded effective CDR and an independently live Q/E reduction', () => {
  const haste = fixture('haste', false)
  const { flat } = haste
  const paint = bindStats({
    querySelector: (selector: string) => (selector === '[data-flat-cdr]' ? flat : null),
    querySelectorAll: () => [haste.node],
  } as unknown as HTMLElement)
  const stats = { haste: 0, flatCdr: 0 } as Stats
  paint(stats)
  assert.equal(haste.value.textContent, '0 (0%)')
  assert(flat.hidden)
  stats.haste = 145
  stats.flatCdr = 1.5
  paint(stats)
  assert.equal(haste.value.textContent, '145 (59%)')
  assert(!flat.hidden)
  assert.equal(flat.textContent, '−1.5s Q/E')
  const writes = haste.writes()
  paint({ ...stats })
  assert.equal(haste.writes(), writes)
  stats.flatCdr = 1
  paint(stats)
  assert.equal(flat.textContent, '−1.0s Q/E')
  assert.equal(haste.writes(), writes + 1)
  paint({ ...stats, flatCdr: 0 })
  assert(flat.hidden)
  paint({ ...stats, haste: 200, flatCdr: 0.4 })
  assert.equal(haste.value.textContent, '200 (67%)')
  assert(!flat.hidden)
  assert.equal(flat.textContent, '−0.4s Q/E')
  paint({ ...stats, haste: 50_000 })
  assert.equal(haste.value.textContent, '50000 (>99%)')
})

test('Shop shows beneficial reductions as fewer seconds and does not promise a duplicate passive', () => {
  const flat = fixture('flatCdr')
  const paint = bindStats({
    querySelector: () => null,
    querySelectorAll: () => [flat.node],
  } as unknown as HTMLElement)
  paint({ flatCdr: 0 } as Stats)
  assert(flat.node.hidden)
  paint({ flatCdr: 0.4 } as Stats, { flatCdr: 0.5 })
  assert(!flat.node.hidden)
  assert.equal(flat.value.textContent, '−0.4s')
  assert.equal(flat.pill.textContent, '−0.5s')
  assert(!flat.loss.has('mh-loss'))
  paint({ flatCdr: 0.9 } as Stats)
  assert(flat.pill.hidden)
  paint({ flatCdr: 0.9 } as Stats, { flatCdr: -0.5 })
  assert.equal(flat.pill.textContent, '+0.5s')
  assert(flat.loss.has('mh-loss'))
})

test('Desktop C and Shop show points alone, including net gains and consumed component losses', () => {
  for (const shop of [false, true]) {
    const haste = fixture('haste', shop)
    const paint = bindStats({
      querySelector: () => null,
      querySelectorAll: () => [haste.node],
    } as unknown as HTMLElement)
    const stats = { haste: 145, flatCdr: 1.5 } as Stats
    paint(stats)
    assert.equal(haste.value.textContent, '145')
    assert(haste.pill.hidden)
    if (!shop) continue
    paint(stats, { haste: -8 })
    assert(!haste.pill.hidden)
    assert.equal(haste.pill.textContent, '−8')
    assert(haste.loss.has('mh-loss'))
    paint(stats, { haste: 35 })
    assert.equal(haste.pill.textContent, '+35')
    assert(!haste.loss.has('mh-loss'))
    paint(stats, { haste: 0 })
    assert(haste.pill.hidden)
  }
})

test('unchanged snapshots are quiet and both in-place mutations and new stat sheets refresh live', () => {
  const ad = fixture('ad'),
    as = fixture('interval'),
    vamp = fixture('lifesteal'),
    pen = fixture('percentPen')
  const rows = [ad, as, vamp, pen]
  const paint = bindStats({
    querySelector: () => null,
    querySelectorAll: () => rows.map((row) => row.node),
  } as unknown as HTMLElement)
  const sheet = {
    ad: 148,
    interval: 0.8,
    lifesteal: 0,
    percentPen: 0,
  } as Stats
  paint(sheet)
  assert.equal(ad.value.textContent, '148')
  assert.equal(as.value.textContent, '1.25')
  assert(vamp.node.hidden && pen.node.hidden)
  sheet.ad += 12
  sheet.lifesteal = 0.55
  const changes = {
    ad: 18,
    interval: 0.125,
    lifesteal: -0.1,
    percentPen: 0.35,
  }
  paint(sheet, changes)
  assert.equal(ad.value.textContent, '160')
  assert.equal(ad.pill.textContent, '+18')
  assert.equal(vamp.value.textContent, '55%')
  assert.equal(vamp.pill.textContent, '−10%')
  assert(vamp.loss.has('mh-loss'))
  assert.equal(pen.pill.textContent, '+35%')
  assert.equal(as.pill.textContent, '+0.13')
  assert(!vamp.node.hidden && !pen.node.hidden)
  const writes = rows.map((row) => row.writes())
  paint({ ...sheet }, changes)
  assert.deepEqual(
    rows.map((row) => row.writes()),
    writes,
  )
  paint({ ...sheet, ad: 178, lifesteal: 0, percentPen: 0.35 })
  assert.equal(ad.value.textContent, '178')
  assert(vamp.node.hidden && !pen.node.hidden)
  assert.equal(pen.value.textContent, '35%')
  assert(rows.every((row) => row.pill.hidden))
  paint(sheet, { interval: 0.003, lifesteal: 0.0001 })
  assert.equal(as.pill.textContent, '+<0.01')
  assert.equal(vamp.pill.textContent, '+<0.1%')
  assert(!vamp.loss.has('mh-loss'))
})
