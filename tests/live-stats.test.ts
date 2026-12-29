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
      assert.equal(stats.length, layout === 'mini' ? 8 : layout === 'info' ? 16 : 18)
      assert.equal(html.match(/55%/g)?.length ?? 0, layout === 'info' ? 2 : 0)
      assert.equal(html.includes('mh-stat-delta'), layout === 'shop')
      assert(!html.includes('undefined'))
      assert(!html.includes('<button'))
    }
  }
})

// Only use the DOM operations supported by a mounted stat row. Count writes
// so a new snapshot with identical numbers cannot disturb a native scroll.
function fixture(key: keyof Stats) {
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
    querySelector: (selector: string) => (selector === '.mh-stat-value' ? value : pill),
  }
  return { node, value, pill, loss, writes: () => writes }
}

test('unchanged snapshots are quiet and both in-place mutations and new stat sheets refresh live', () => {
  const ad = fixture('ad'),
    as = fixture('interval'),
    vamp = fixture('lifesteal'),
    pen = fixture('percentPen')
  const rows = [ad, as, vamp, pen]
  const paint = bindStats({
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
