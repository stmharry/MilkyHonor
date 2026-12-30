// Sample the final canvas transform against the rendered head, including
// camera smoothing, combat poses, a crossing wave and loss of team vision.
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { fixture } from './fixture.mjs'
import { playTest } from './play-test.mjs'

const mobile = process.env.MOBILE_WEBKIT === '1'
const label = 'sticker-motion-' + (mobile ? 'webkit' : 'chromium')
const bundle = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
      import { Game } from './src/sim/game.ts'
      import { unit } from './src/sim/units.ts'
      import { Battle } from './src/view/battle.ts'
      import { Surface } from './src/view/surface.ts'

      document.body.dataset.page = 'battle'
      const surface = new Surface(document.querySelector('#scene'))
      surface.quality('battery')
      const game = new Game({ mode: 'duel', seed: 38, players: [
        { team: 0, name: 'Blue', lane: 'mid', hero: 'egg', spell: 'flash' },
        { team: 1, name: 'Red', lane: 'mid', hero: 'frog', spell: 'flash' },
      ] })
      const [blue, red] = game.players.map(id => game.get(id))
      const { world } = game
      const wave = Array.from({ length: 14 }, (_, i) => unit(200 + i, 'melee', i % 2, { x: 30, z: 11 }))
      world.units.push(...wave)
      world.tick = 600
      world.time = 30
      Object.assign(blue, { x: 25, z: 15, moving: true })
      Object.assign(red, { x: 34, z: 16, moving: true })
      game.input(red.id, { sticker: 'gg' })
      game.input(blue.id, { signal: { id: 'nice' } })
      const b = new Battle(surface, game.arena, 0, 'en')
      const overlay = b.overlay
      const image = overlay.stickers.images.get('gg')
      await image.decode()
      const c = document.querySelector('#field-ink').getContext('2d')
      let pop
      const draw = c.drawImage
      c.drawImage = function(source, ...args) {
        if (source === image) pop = this.getTransform()
        draw.call(this, source, ...args)
      }
      window.moveWave = i => {
        pop = null
        world.time = (world.tick = 600 + i) / 20
        blue.x = 25 + i * 0.12
        red.x = 34 - i * 0.13
        red.z = 16 + Math.sin(i / 6)
        wave.forEach((u, n) => {
          u.x = 24 + n + (n % 2 ? -1 : 1) * (i - 12) * 0.26
          u.z = 11.4 + Math.sin(i / 3 + n) * 1.4 + Math.max(0, 9 - i) * 0.65
        })
        if (i === 10 || i === 20) game.combat.damage(blue, red, 74)
        if (i === 26) Object.assign(red, game.arena.bases[1])
        const frame = game.view(0)
        b.draw(frame, blue, 0.05)
        const project = u => {
          const a = b.labels.find(l => l.u.id === u.id)
          return a && b.screen(a, a.height)
        }
        const anchor = project(red)
        if (!anchor || !pop) return { visible: !!anchor, drawn: !!pop }
        const ratio = c.getTransform().a
        const x = pop.e / ratio, y = pop.f / ratio
        const speech = overlay.pins[0], speaker = project(blue)
        const rise = 45 * overlay.size
        const error = Math.max(Math.abs(x - anchor.x), Math.abs(y - (anchor.y - rise - 9 - 21)),
          Math.abs(speech.x + speech.w / 2 - speaker.x),
          Math.abs(speech.y + speech.h + 10 - (speaker.y - rise)))
        const crossed = overlay.bars.some(r => !r.hero && x >= r.x - 21 && x <= r.x + r.w + 21 &&
          y >= r.y - 21 && y <= r.y + r.h + 21)
        return { x, y, error, crossed, tilt: Math.abs(pop.b) + Math.abs(pop.c), hp: red.hp }
      }
      window.endWave = () => { b.dispose(); surface.dispose() }
      document.querySelector('#loading').hidden = true
    `,
  },
  bundle: true,
  format: 'esm',
  write: false,
  loader: { '.css': 'empty' },
})

await playTest(
  label,
  async ({ page, ready, site, shot }) => {
    await fixture(page, bundle)
    await page.goto(site)
    await ready()
    const frames = []
    for (let i = 0; i <= 25; i++) {
      const point = await page.evaluate((i) => window.moveWave(i), i)
      assert.ok(point.error < 0.01 && !point.tilt, JSON.stringify({ i, point }))
      const last = frames.at(-1)
      if (last) assert.ok(Math.hypot(point.x - last.x, point.y - last.y) < 10, 'Jump at frame ' + i)
      frames.push(point)
      if (i === 13) await shot(label)
    }
    assert.ok(frames[0].x - frames.at(-1).x > 100 && frames.at(-1).hp < frames[0].hp)
    assert.ok(frames.some((f) => f.crossed) && frames.some((f) => !f.crossed))
    assert.deepEqual(await page.evaluate(() => window.moveWave(26)), { visible: false, drawn: false })
    await page.evaluate(() => window.endWave())
    console.log(frames.length, 'frames, max anchor error (CSS px)', Math.max(...frames.map((f) => f.error)))
  },
  [852, 393],
  mobile,
  undefined,
  { skipBoot: true },
)
