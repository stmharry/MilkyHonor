// Run after npm run build. MOBILE_WEBKIT=1 selects the WebKit touch context.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { build } from 'esbuild'
import sharp from 'sharp'
import { fixture } from './fixture.mjs'
import { playTest } from './play-test.mjs'

const width = 1200
const height = 675
const name = '<x-p>A</x-p>'

function duel({ won = true, hero = 'frog', items = ['grip', 'axe', 'chin'] } = {}) {
  const me = {
    id: 1, hero, name, team: 0, bot: false, level: 12, items, augments: [],
    score: {
      kills: 4, deaths: 2, assists: 0, damage: 16000, taken: 12000, towers: 2400,
      earned: 8000, healed: 400, lastHits: 54,
    },
    values: [16000, 12000, 100, 8000, 2400, 2],
    axes: [1, 0.75, 1, 1, 1, 1],
    rating: 11.5, medal: '', medals: [], winner: won,
  }
  const rival = {
    id: 2, hero: 'powder', name: 'Snow', team: 1, bot: true, level: 11,
    items: ['treads', 'oven', 'frostgrip'], augments: [],
    score: {
      kills: 2, deaths: 4, assists: 0, damage: 12000, taken: 16000, towers: 1200,
      earned: 7000, healed: 0, lastHits: 40,
    },
    values: [12000, 16000, 100, 7000, 1200, 0.5],
    axes: [0.75, 1, 1, 0.875, 0.5, 0.25],
    rating: 8.8, medal: '', medals: [], winner: !won,
  }
  return { mode: 'duel', seconds: 385, kills: [4, 2], players: [me, rival], me, won }
}

async function pixels(png) {
  assert.deepEqual(png.subarray(0, 8), Buffer.from('89504e470d0a1a0a', 'hex'))
  // Composite first so invisible RGB under transparent pixels cannot pass.
  const { data, info } = await sharp(png).flatten().raw().toBuffer({ resolveWithObject: true })
  assert.deepEqual([info.width, info.height, info.channels], [width, height, 3])
  let colorful = 0, light = 0, dark = 0
  for (let i = 0; i < data.length; i += 3) {
    const r = data[i], g = data[i + 1], b = data[i + 2]
    if (Math.max(r, g, b) - Math.min(r, g, b) > 30) colorful++
    const luminance = 0.21 * r + 0.72 * g + 0.07 * b
    if (luminance > 160) light++
    if (luminance < 95) dark++
  }
  assert.ok(light > 1000 && dark > 1000, 'card lacks contrast')
  assert.ok(colorful > 1000, 'card lacks color')
  return data
}

test('the raster check rejects black and uniformly colored PNGs', async () => {
  for (const background of ['black', '#48c48a']) {
    const png = await sharp({ create: { width, height, channels: 3, background } }).png().toBuffer()
    await assert.rejects(pixels(png), /card lacks contrast/)
  }
})

function changed(before, after, field) {
  // Compare only within this engine. Ignore minor antialiasing differences.
  let count = 0
  for (let i = 0; i < before.length; i += 3) {
    if (
      Math.abs(before[i] - after[i]) > 24 ||
      Math.abs(before[i + 1] - after[i + 1]) > 24 ||
      Math.abs(before[i + 2] - after[i + 2]) > 24
    ) count++
  }
  assert.ok(count > 150, `${field} changed just ${count} visible pixels`)
}

test('renderMatchCard draws a local, detached, localized PNG from the supplied report', async () => {
  assert.ok(!process.env.SITE, 'Card fixtures require a local build')
  const bundle = await build({
    stdin: {
      contents: `
        import { renderMatchCard } from './src/ui/match-card.ts'
        window.renderMatchCard = renderMatchCard
        document.querySelector('#loading').remove()
      `,
      resolveDir: process.cwd(),
    },
    bundle: true,
    format: 'esm',
    write: false,
    loader: { '.css': 'empty' },
    define: {
      'import.meta.env.PROD': 'false',
      __VERSION__: JSON.stringify(JSON.parse(readFileSync('package.json')).version),
    },
  })

  await playTest('card-raster', async ({ page: card, site, ready }) => {
    const unexpected = []
    const origin = new URL(site).origin
    await fixture(card, bundle)
    await card.route(/^https?:/, (route) => {
      const request = route.request()
      if (new URL(request.url()).origin === origin && ['GET', 'HEAD'].includes(request.method()))
        return route.fallback()
      unexpected.push(request.method() + ' ' + request.url())
      return route.abort()
    })
    await card.routeWebSocket(/.*/, (socket) => {
      unexpected.push(socket.url())
      return socket.close()
    })
    await card.addInitScript(() => {
      window.problems = []
      window.labels = []
      // A custom element detects even a detached innerHTML parse of the name.
      customElements.define('x-p', class extends HTMLElement {
        constructor() {
          super()
          window.problems.push('interpreted player name as markup')
        }
      })
      new MutationObserver((records) => {
        // The production HTML itself includes the original #scene canvas.
        for (const record of records) {
          for (const node of record.addedNodes) {
            if (node.matches?.('canvas:not(#scene)') || node.querySelector?.('canvas:not(#scene)'))
              window.problems.push('attached a canvas')
          }
        }
      }).observe(document, { childList: true, subtree: true })

      for (const type of [CanvasRenderingContext2D, window.OffscreenCanvasRenderingContext2D]) {
        if (!type) continue
        const draw = type.prototype.fillText
        type.prototype.fillText = function (text, ...args) {
          if (this.canvas.isConnected) window.problems.push('drew on a mounted canvas')
          window.labels.push(String(text))
          return draw.call(this, text, ...args)
        }
      }
    })
    await card.goto(site)
    await ready(card)

    async function render(options, lang, title) {
      const result = await card.evaluate(async ({ report, lang }) => {
        window.labels = []
        const blob = await window.renderMatchCard(report, lang)
        if (!(blob instanceof Blob) || blob.type !== 'image/png') throw Error('Expected a PNG Blob')
        const reader = new FileReader()
        const url = await new Promise((resolve, reject) => {
          reader.onload = () => resolve(reader.result)
          reader.onerror = () => reject(reader.error)
          reader.readAsDataURL(blob)
        })
        return { png: url.split(',')[1], labels: window.labels, problems: window.problems }
      }, { report: duel(options), lang })
      assert.deepEqual(unexpected, [])
      assert.deepEqual(result.problems, [])
      const text = result.labels.join('').replace(/\s/g, '')
      assert.ok(text.includes(name), 'draw player name literally')
      assert.match(text, title)
      return pixels(Buffer.from(result.png, 'base64'))
    }

    const win = /victory|win/i
    const base = await render({}, 'en', win)
    changed(base, await render({ hero: 'sigma' }, 'en', win), 'hero')
    changed(base, await render({ items: ['treads', 'oven', 'mirror'] }, 'en', win), 'equipment')
    changed(base, await render({ won: false }, 'en', /defeat|loss/i), 'result')
    await render({}, 'tw', /勝利/)
    await render({}, 'cn', /胜利/)
    assert.deepEqual(unexpected, [])
  }, [844, 390], process.env.MOBILE_WEBKIT === '1', undefined, { skipBoot: true })
})
