import assert from 'node:assert/strict'
import test from 'node:test'
import type { Frame, Kind, Unit, Vec } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'
import type { Battle } from '../src/view/battle.ts'
import { Overlay, type Label } from '../src/view/field-overlay.ts'
import { placeChampion, placeChampionRect } from '../src/view/nameplates.ts'

test('only viewport edges can shift the projected anchor', () => {
  const screen = { width: 568, height: 320 }
  const plate = { x: 0, y: 0, w: 0, h: 0 }
  const packed = new Float64Array(8)
  for (const size of [0.81, 1, 1.26]) {
    for (const gold of [0, 120, 200]) {
      for (const barWidth of [76 * size, 88 * size]) {
        for (const x of [0, 120, 220.5, 568]) {
          for (const y of [-20, 90, 160, 318]) {
            placeChampion(plate, x, y, barWidth, size, gold, screen)
            placeChampionRect(packed, 4, x, y, barWidth, size, gold, screen)
            assert.deepEqual(
              { x: packed[4], y: packed[5], w: packed[6], h: packed[7] },
              plate,
            )
            assert.ok(plate.x >= 0 && plate.x + plate.w <= screen.width)
            if (!x) assert.equal(plate.x, 0)
            else if (x === screen.width) assert.equal(plate.x + plate.w, screen.width)
            else assert.equal(plate.x + 62 * size, x)
            assert.equal(plate.y, y < 0 ? (gold ? 21 : 19) * size : y > 300 ? 320 - 15 * size : y)
          }
        }
      }
    }
  }
})

function label(id: number, kind: Kind, x: number, z: number, height = 2): Label {
  const u = unit(id, kind, id <= 5 ? 0 : 1, { x, z })
  if (kind === 'hero') {
    u.hero = 'tea'
    u.name = 'Player ' + id
    u.level = id
    u.hats = 22 + id
    u.state.streak = 3
  }
  u.stats.hp = 1000
  u.hp = 500
  u.shield = 100
  u.stats.mp = 100
  u.mp = 50
  return { x, z, height, u }
}

type Draw = { value: string; x: number; y: number; w?: number }
function withOverlay(
  run: (overlay: Overlay, battle: Battle, ink: Draw[], fonts: string[], gradients: number[]) => void,
) {
  const draws: Draw[] = []
  const fonts: string[] = []
  const gradients: number[] = []
  const c = {
    fillStyle: '',
    set font(value: string) {
      fonts.push(value)
    },
    fillText(value: string, x: number, y: number) {
      draws.push({ value, x, y })
    },
    fillRect(x: number, y: number, w: number) {
      draws.push({ value: this.fillStyle, x, y, w })
    },
    createRadialGradient(w: number) {
      gradients.push(w)
      return { addColorStop() {} }
    },
    clearRect() {
      draws.length = 0
    },
    lineTo() {
      assert.ok(inPath, 'unexpected nameplate tether')
    },
    translate() {},
    scale() {},
    rotate() {},
    moveTo() { inPath = true },
    closePath() { inPath = false },
    save() {},
    restore() {},
    setTransform() {},
    strokeText() {},
    beginPath() { inPath = false },
    roundRect() {},
    arc() {},
    fill() {},
    stroke() {},
  }
  let inPath = false
  const b = {
    ppm: 20,
    arena: { width: 80, height: 80, brush: [] },
    team: 0,
    surface: { width: 970, height: 630, tier: 0, gl: { domElement: { after() {} } } },
    screen(p: Vec, height: number, out: { x: number; y: number }) {
      out.x = p.x
      out.y = p.z - height * 10
      return out
    },
  } as unknown as Battle
  Object.defineProperty(globalThis, 'devicePixelRatio', { configurable: true, value: 1 })
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { createElement: () => ({ getContext: () => c, remove() {} }) },
  })
  try {
    const overlay = new Overlay(b, 'en')
    run(overlay, b, draws, fonts, gradients)
    overlay.dispose()
  } finally {
    Reflect.deleteProperty(globalThis, 'document')
    Reflect.deleteProperty(globalThis, 'devicePixelRatio')
  }
}

test('ten overlapping champions keep every part fixed through repeated frames, movement and lost vision', () => {
  withOverlay((overlay, battle, ink) => {
    const labels = Array.from({ length: 10 }, (_, i) => label(i + 1, 'hero', 470 + i, 300 - i, 3 - i * 0.2))
    const me = labels[0].u
    battle.targetId = 7
    const frame = { events: [], time: 10, roster: labels.map((at) => at.u) } as unknown as Frame
    const draw = (list: Label[], own?: Unit) => overlay.draw(frame, own, list, null, 'full')
    for (let tick = 0; tick < 30; tick++) {
      const tv = tick % 3 === 0
      const visible = tick % 4 ? labels : labels.filter((at) => at.u.id !== 6)
      const ordered = visible.filter((at) => tv || at.u !== me)
      if (!tv) ordered.push(labels[0])
      draw(tick % 2 ? visible : [...visible].reverse(), tv ? undefined : me)
      const by = (value: string) => ink.filter((d) => d.value === value)
      assert.deepEqual(
        ink.filter((d) => d.value.startsWith('Player')).map((d) => d.value),
        ordered.map((at) => at.u.name),
      )
      const health = by('#582e32'),
        shield = by('#fff8d3'),
        resource = by('#47b4ff'),
        coins = by('+120')
      for (const parts of [health, shield, resource, coins]) assert.equal(parts.length, ordered.length)
      assert.equal(by('#ffde92').length, tv ? 0 : 1)
      for (const [i, at] of ordered.entries()) {
        const width = at.u === me && !tv ? 88 : 76
        const x = at.x - width / 2
        const y = Math.round(at.z - 10 * at.height - 24)
        assert.deepEqual(health[i], { value: '#582e32', x, y, w: width })
        assert.deepEqual(shield[i], { value: '#fff8d3', x: at.x, y, w: width * 0.1 })
        assert.deepEqual(resource[i], { value: '#47b4ff', x, y: y + 7, w: width / 2 })
        assert.deepEqual(by(at.u.name), [{ value: at.u.name, x: at.x - 9, y: y - 3 }])
        const level = String(at.u.level)
        assert.deepEqual(by(level), [{ value: level, x: x - 7, y: y + 4 }])
        if (i + 1 < ordered.length) assert.ok(ink.indexOf(by(level)[0]) < ink.indexOf(health[i + 1]))
        assert.deepEqual(coins[i], { value: '+120', x: x + width + 33.5, y: y + 6 })
        const hats = '×' + at.u.hats
        assert.deepEqual(by(hats), [{ value: hats, x: x + width + 34, y: y - 6 }])
      }
      labels[9].x += tick % 2 ? -1 : 1
    }
    draw([])
    assert.deepEqual(ink, [])
    const hidden = labels[9]
    hidden.u.x = hidden.u.z = -1
    draw([hidden])
    assert.deepEqual(ink, [])
  })
})

test('small units, structures and bosses, then champions each paint in projected depth order', () => {
  withOverlay((overlay, _, ink) => {
    const labels = [
      label(1, 'hero', 401, 200),
      label(2, 'tower', 402, 290),
      label(3, 'red', 403, 360),
      label(4, 'tyrant', 404, 300, 5),
      label(5, 'hero', 405, 215, 5),
      label(6, 'melee', 406, 350),
    ]
    labels[2].u.team = labels[3].u.team = 2
    const f = { events: [], time: 10 } as unknown as Frame
    overlay.draw(f, undefined, labels, null, 'full')
    assert.deepEqual(
      ink.filter((d) => d.value === '#582e32').map((d) => d.x + d.w! / 2),
      [406, 403, 404, 402, 405, 401],
    )
  })
})

test('exact ties keep a stable order with the lock and then the player on top', () => {
  withOverlay((overlay, battle, ink) => {
    const labels = [4, 3, 2, 1].map((id) => label(id, 'hero', 400, 220))
    const me = labels[0].u
    labels[3].u.team = 1
    battle.lockedId = battle.targetId = 1
    const f = { events: [], time: 10 } as unknown as Frame
    for (const list of [labels, [...labels].reverse()]) {
      overlay.draw(f, me, list, null, 'full')
      assert.deepEqual(
        ink.filter((d) => d.value.startsWith('Player')).map((d) => d.value),
        ['Player 2', 'Player 3', 'Player 1', 'Player 4'],
      )
    }
  })
})

test('loading primes combat fonts and reuses the low-health gradient until resize', () => {
  withOverlay((overlay, b, ink, fonts, gradients) => {
    overlay.warm()
    assert.ok(fonts.includes('italic 900 17px system-ui') && fonts.includes('italic 900 28px system-ui'))
    assert.deepEqual(ink, [])
    assert.equal(gradients.length, 1)
    const at = label(1, 'hero', 400, 200)
    at.u.hp = 10
    const draw = () => overlay.draw({ events: [], time: 10 } as unknown as Frame, at.u, [at], null, 'full')
    draw()
    assert.equal(gradients.length, 1)
    b.surface.width = 800
    draw()
    assert.equal(gradients.length, 2)
  })
})

test('status titles, recall rounding, dummy HP, high hats and move marker stay exact across all locales', () => {
  const expected: Record<
    'tw' | 'en' | 'cn',
    { stun: string; stasis: string; root: string; taunt: string; fear: string; recall: string; hidden: string }
  > = {
    tw: { stun: '暈眩', stasis: '凝固', root: '定身', taunt: '嘲諷', fear: '恐懼', recall: '回城', hidden: '隱蔽' },
    en: { stun: 'Stunned', stasis: 'Stasis', root: 'Rooted', taunt: 'Taunted', fear: 'FEARED', recall: 'Recall', hidden: 'Hidden' },
    cn: { stun: '晕眩', stasis: '凝固', root: '定身', taunt: '嘲讽', fear: '恐惧', recall: '回城', hidden: '隐蔽' },
  }
  for (const lang of ['tw', 'en', 'cn'] as const) {
    const texts: string[] = []
    const ellipses: { x: number; y: number; rx: number; ry: number; alpha: number; stroke: string }[] = []
    const c = {
      fillStyle: '',
      strokeStyle: '',
      globalAlpha: 1,
      set font(_: string) {},
      fillText(value: string) {
        texts.push(value)
      },
      fillRect() {},
      clearRect() {
        texts.length = 0
        ellipses.length = 0
      },
      ellipse(x: number, y: number, rx: number, ry: number) {
        ellipses.push({ x, y, rx, ry, alpha: this.globalAlpha, stroke: '' })
      },
      stroke() {
        if (ellipses.length && !ellipses.at(-1)!.stroke) ellipses.at(-1)!.stroke = this.strokeStyle
      },
      createRadialGradient: () => ({ addColorStop() {} }),
      lineTo() {},
      translate() {},
      scale() {},
      rotate() {},
      moveTo() {},
      closePath() {},
      save() {},
      restore() {},
      setTransform() {},
      strokeText() {},
      beginPath() {},
      roundRect() {},
      arc() {},
      fill() {},
    }
    const b = {
      ppm: 20,
      arena: { width: 80, height: 80, brush: [{ x: 400, z: 220, r: 5 }] },
      team: 0,
      surface: { width: 970, height: 630, tier: 0, gl: { domElement: { after() {} } } },
      screen(p: Vec, height: number, out: { x: number; y: number }) {
        out.x = p.x
        out.y = p.z - height * 10
        return out
      },
    } as unknown as Battle
    Object.defineProperty(globalThis, 'devicePixelRatio', { configurable: true, value: 1 })
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: { createElement: () => ({ getContext: () => c, remove() {} }) },
    })
    try {
      const overlay = new Overlay(b, lang)
      const at = label(1, 'hero', 400, 220)
      const u = at.u
      u.level = 35
      u.hats = 300
      const f = { events: [], time: 10, units: [u], roster: [u], walls: [] } as unknown as Frame
      const draw = () => overlay.draw(f, u, [at], null, 'full')

      // Brush hidden + uncapped level/hat fallbacks
      draw()
      assert.ok(texts.includes(expected[lang].hidden))
      assert.ok(texts.includes('35'))
      assert.ok(texts.includes('×300'))

      // CC priority and exact recall rounding including .x5 half-tenth boundaries and >12s
      for (const baseTime of [0, 10]) {
        f.time = baseTime
        for (const rem of [0.05, 0.15, 0.25, 1.05, 3.99, 6.0, 12.0, 15.35]) {
          u.buffs = {}
          u.recallUntil = f.time + rem
          draw()
          const exact = (u.recallUntil - f.time).toFixed(1)
          assert.ok(texts.includes(expected[lang].recall + ' ' + exact), `${lang} base=${baseTime} rem=${rem}`)
        }
      }
      f.time = 10
      u.recallUntil = 0
      u.buffs = { fear: { until: 11, source: 2, value: 1 } }
      draw()
      assert.ok(texts.includes(expected[lang].fear))
      u.buffs = { taunt: { until: 11, source: 2, value: 1 } }
      draw()
      assert.ok(texts.includes(expected[lang].taunt))
      u.buffs = { root: { until: 11, source: 2, value: 1 } }
      draw()
      assert.ok(texts.includes(expected[lang].root))
      u.buffs = { stasis: { until: 11, source: 2, value: 1 } }
      draw()
      assert.ok(texts.includes(expected[lang].stasis))
      u.buffs = { stun: { until: 11, source: 2, value: 1 } }
      draw()
      assert.ok(texts.includes(expected[lang].stun))

      // Target dummy HP updates dynamically
      const dummyUnit: Unit = { ...u, buffs: {}, dummy: true, hp: 432.1 }
      const dummyAt: Label = { ...at, u: dummyUnit }
      overlay.draw(f, undefined, [dummyAt], null, 'full')
      assert.ok(texts.includes('433 HP'))
      dummyUnit.hp = 120
      overlay.draw(f, undefined, [dummyAt], null, 'full')
      assert.ok(texts.includes('120 HP'))

      // Move marker fades via globalAlpha, restores globalAlpha=1, and expires past 0.66s
      u.buffs = {}
      overlay.mark({ x: 250, z: 180 }, 10)
      f.time = 10.2
      draw()
      assert.equal(ellipses.length, 1)
      assert.equal(ellipses[0].x, 250)
      assert.equal(ellipses[0].y, 180)
      assert.equal(ellipses[0].stroke, '#a2fff3')
      assert.ok(Math.abs(ellipses[0].alpha - 0.7) < 1e-9)
      assert.equal(c.globalAlpha, 1)
      f.time = 10.7
      draw()
      assert.equal(ellipses.length, 0)

      overlay.dispose()
    } finally {
      Reflect.deleteProperty(globalThis, 'document')
      Reflect.deleteProperty(globalThis, 'devicePixelRatio')
    }
  }
})

test('overlay handles bursts past initial pool size and trims pools cleanly afterward', () => {
  withOverlay((overlay, _, ink) => {
    const crowd = Array.from({ length: 300 }, (_, i) => label(i + 1, i < 10 ? 'hero' : 'melee', 100 + (i % 70) * 10, 120 + Math.floor(i / 70) * 60))
    const f = { events: [], time: 10 } as unknown as Frame
    overlay.draw(f, crowd[0].u, crowd, null, 'full')
    assert.equal(ink.filter((d) => d.value === '#582e32').length, 300)
    overlay.draw(f, crowd[0].u, crowd.slice(0, 4), null, 'full')
    assert.equal(ink.filter((d) => d.value === '#582e32').length, 4)
  })
})
