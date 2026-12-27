import { padMenuAction, PadShop } from '../src/ui/control/pad-shop.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  canonical,
  faceLabels,
  glyphs,
  hat,
  menuKeys,
  profile,
  readPads,
} from '../src/ui/control/pad.ts'
import { PadReader, rumble } from '../src/ui/control/pad-driver.ts'
import { FaceCalibration, validFace } from '../src/ui/control/pad-face.ts'
import { padButtons } from '../src/ui/control/input.ts'

function pad(
  id: string,
  index = 0,
  mapping = 'standard',
  axes = [0, 0, 0, 0],
  buttons: number[] = [],
  count = 16,
) {
  return {
    id,
    index,
    connected: true,
    mapping,
    axes,
    buttons: Array.from({ length: count }, (_, i) => ({
      value: buttons.includes(i) ? 1 : 0,
      pressed: buttons.includes(i),
    })),
  }
}
const combined = 'Nintendo Switch Joy-Con (L/R)'
const raw = (l: boolean, dir: number, buttons: number[] = []) =>
  pad(
    l ? '057e-2006' : '057e-2007',
    l ? 4 : 2,
    '',
    [0, 0, 0, 0, 0, 0, 0, 0, 0, dir === 8 ? 3.285714 : (dir * 2) / 7 - 1],
    buttons,
  )
const vec = (p: { x: number; y: number } | null) =>
  p ? [Math.round(1000 * p.x), Math.round(1000 * p.y)] : null

test('detects controller layouts without mistaking a combined device for a left half', () => {
  for (const id of [
    combined,
    'Joy-Con (L) + Joy-Con (R)',
    '057e-2009',
    'Nintendo Switch Pro Controller',
    'Pro Controller',
  ])
    assert.equal(profile(id), 'switch', id)
  for (const id of [
    'Joy-Con (L)',
    'Joy Con Left',
    'Nintendo 057e:2006',
    '0x057E:0x2006',
    'Joy-Con (L) (Vendor: 057e Product: 2006)',
  ])
    assert.equal(profile(id), 'left', id)
  for (const id of ['JOY-CON (R)', 'Joy-Con right', '057e-2007', '0x057E:0x2007'])
    assert.equal(profile(id), 'right', id)
  assert.equal(profile('DualSense Wireless Controller (054c-0ce6)'), 'sony')
  assert.equal(profile('Xbox Wireless Controller'), 'generic')
  assert.equal(profile(''), 'generic')
})
test('standard combined Nintendo positions map to the physical letters, triggers, D-pad and stick clicks', () => {
  const result = readPads([
    null,
    pad(
      combined,
      1,
      'standard',
      [1, 0, 0, -1],
      Array.from({ length: 16 }, (_, i) => i),
    ),
  ])!
  assert.deepEqual(vec(result.left), [1000, 0])
  assert.deepEqual(vec(result.right), [0, -1000])
  assert.deepEqual(
    [...result.held].sort((a, b) => a - b).map((i) => padButtons[canonical(result.layout, i)!] ?? i),
    [
      'cancel',
      'attack',
      'last',
      'push',
      'e',
      'q',
      'r',
      'attack',
      8,
      9,
      10,
      11,
      'spell',
      'heal',
      'recall',
      'active',
    ],
  )
  assert.deepEqual(glyphs(result.layout), {
    attack: 'ZR / A',
    q: 'R',
    e: 'L',
    r: 'ZL',
    last: 'Y',
    push: 'X',
    cancel: 'B',
    spell: '↑',
    heal: '↓',
    recall: '←',
    active: '→',
    quickBuy1: '−',
    quickBuy2: 'L3',
    shop: '+',
    board: 'R3',
    ok: 'A',
    back: 'B',
    order: 'X',
    inventory: 'Y',
    prev: 'L',
    next: 'R',
  })
  assert.deepEqual(menuKeys('switch'), {
    ok: 1,
    back: 0,
    order: 3,
    inventory: 2,
    shop: 9,
    board: 11,
    trigger: 7,
  })
  assert.equal(glyphs('generic').attack, 'RT / A')
  assert.equal(menuKeys('generic').ok, 0)
  assert.equal(glyphs('sony').cancel, '○')
})
test('POV input covers all eight octants, preserving neutral and avoiding phantom movement', () => {
  assert.deepEqual(
    Array.from({ length: 8 }, (_, i) => vec(hat((i * 2) / 7 - 1))),
    [
      [0, -1000],
      [707, -707],
      [1000, 0],
      [707, 707],
      [0, 1000],
      [-707, 707],
      [-1000, 0],
      [-707, -707],
    ],
  )
  for (const a of [undefined, 0, NaN, 3.285714, Infinity, -2]) assert.equal(hat(a), null)
})
test('a raw Joy-Con pair fuses in either array order, inverting the sideways hats and matching every upright button', () => {
  const l = raw(true, 0, [0, 1, 2, 3, 8, 10, 14, 15]),
    r = raw(false, 2, [0, 1, 2, 3, 9, 11, 14, 15])
  const sample = readPads([r, null, l])!
  assert.equal(sample.layout, 'pair')
  assert.deepEqual(vec(sample.left), [1000, 0])
  assert.deepEqual(vec(sample.right), [0, -1000])
  assert.deepEqual(
    [...sample.held].sort((a, b) => a - b),
    Array.from({ length: 16 }, (_, i) => i),
  )
  assert.deepEqual(readPads([l, r]), sample)
  for (const [source, target] of [
    [0, 14],
    [1, 13],
    [2, 12],
    [3, 15],
    [8, 8],
    [10, 10],
    [14, 4],
    [15, 6],
  ])
    assert.deepEqual([...readPads([raw(true, 8, [source]), raw(false, 8)])!.held], [target])
  for (const [source, target] of [
    [0, 1],
    [1, 3],
    [2, 0],
    [3, 2],
    [9, 9],
    [11, 11],
    [14, 5],
    [15, 7],
  ])
    assert.deepEqual([...readPads([raw(true, 8), raw(false, 8, [source])])!.held], [target])
})
test('single analog halves rotate once, split analog axes stay upright and Chromium horizontal input is already rotated', () => {
  const l = pad('Joy-Con (L)', 0, '', [1, 0]),
    r = pad('Joy-Con (R)', 1, '', [0, 0, 0, 1])
  assert.deepEqual(vec(readPads([l])!.left), [0, -1000])
  assert.deepEqual(vec(readPads([r])!.left), [-1000, 0])
  assert.deepEqual(vec(readPads([l, r])!.left), [1000, 0])
  assert.deepEqual(vec(readPads([l, r])!.right), [0, 1000])
  assert.deepEqual(vec(readPads([raw(true, 2)])!.left), [1000, 0])
  assert.deepEqual(vec(readPads([pad('Joy-Con (L)', 0, 'standard', [0, -1])])!.left), [0, -1000])
  assert.equal(readPads([pad('Xbox', 0, 'standard', [0.08, -0.01, NaN, Infinity])])!.right, null)
})
test('mapped halves join in upright orientation; sideways bindings keep all skill, spell, heal, shop and escape actions', () => {
  const pair = readPads([
    pad('Joy-Con (L)', 0, 'standard', [0, -1], [8, 9, 10, 6]),
    pad('Joy-Con (R)', 1, 'standard', [1, 0], [8, 9, 10, 7]),
  ])!
  assert.deepEqual(
    [...pair.held].sort((a, b) => a - b),
    [4, 5, 6, 7, 8, 9, 10, 11],
  )
  assert.deepEqual(vec(pair.left), [1000, 0])
  assert.deepEqual(vec(pair.right), [0, -1000])
  for (const layout of ['left', 'right'] as const) {
    assert.deepEqual(
      [0, 1, 2, 3, 4, 5].map((i) => padButtons[canonical(layout, i)!]),
      ['attack', 'q', 'e', 'r', 'spell', 'heal'],
    )
    assert.deepEqual(
      [0, 1, 2, 3, 4].map((i) => canonical(layout, i, true)),
      [14, 15, 2, 3, 11],
    )
    assert.equal(canonical(layout, menuKeys(layout).shop), 9)
    assert.equal(glyphs(layout).cancel, 'SR')
  }
})
test('only rising edges trigger trades and modifier release never fires a combat command', () => {
  const reader = new PadReader()
  const frame = (...buttons: number[]) => reader.read([raw(false, 8, buttons)], 0)!
  frame()
  assert.deepEqual([...frame(15, 0).triggered], [14])
  assert.deepEqual([...frame(0).combat], [14])
  assert.equal(frame(0).triggered.size, 0)
  assert.equal(frame().combat.size, 0)
  assert.deepEqual([...frame(0).triggered], [0])
  frame()
  assert.deepEqual([...frame(14).triggered], [8])
  assert.deepEqual([...frame(14).triggered], [])
  assert.equal(reader.read([], 12), null)
  assert.equal(frame(0).combat.size, 0)
  frame()
  assert.deepEqual([...frame(0).triggered], [0])
})
test('stick navigation repeats after a pause, then faster, without bursts after long frames', () => {
  const r = new PadReader()
  const frame = (n: number, x: number) => r.read([pad('Xbox', 0, 'standard', [x, 0])], n)?.direction
  assert.equal(frame(0, 0), null)
  assert.equal(frame(1, 1), 'right')
  assert.equal(frame(250, 0.93), null)
  assert.equal(frame(331, 0.89), 'right')
  assert.equal(frame(416, 0.99), null)
  assert.equal(frame(562, 0.82), 'right')
  assert.equal(frame(580, -1), 'left')
  assert.equal(frame(590, -0.22), null)
})
test('a disconnected device yields to the active controller, and partial pair input cannot survive a disconnect', () => {
  const reader = new PadReader()
  const l = raw(true, 8),
    r = raw(false, 8)
  const current = reader.read([r, l], 0)!
  assert.equal(current.layout, 'pair')
  assert.equal(reader.read([r, raw(true, 8, [15])], 16)!.combat.has(6), true)
  assert.equal(reader.read([r, { ...l, connected: false }], 32)!.layout, 'right')
  assert.equal(reader.read([r], 48)!.combat.size, 0)
  const xbox = pad('Xbox', 5, 'standard', [1, 0])
  assert.equal(reader.read([r, xbox], 64)!.layout, 'generic')
  assert.equal(readPads([null, { ...xbox, connected: false }]), null)
})
test('rumble tolerates a missing, rejected, unplugged or throwing actuator and drives the connected halves', async () => {
  const p = pad(combined)
  const effects: unknown[] = []
  const devices = [
    p,
    {
      ...p,
      vibrationActuator: {
        playEffect() {
          throw Error('no')
        },
      },
    },
    {
      ...p,
      vibrationActuator: { playEffect: () => Promise.reject(Error('no')) },
    },
    {
      ...p,
      vibrationActuator: {
        playEffect: (...args: unknown[]) => {
          effects.push(args)
          return Promise.resolve('complete' as const)
        },
      },
    },
  ]
  rumble([...devices, { ...devices[3], connected: false }], 0.3, 72)
  await Promise.resolve()
  assert.deepEqual(effects, [
    [
      'dual-rumble',
      {
        duration: 72,
        startDelay: 0,
        strongMagnitude: 0.3,
        weakMagnitude: 0.18,
      },
    ],
  ])
})

test('a slow first frame after a D-pad tap cannot skip a second hero', () => {
  const r = new PadReader()
  const sample = (at: number, ...keys: number[]) =>
    r.read([pad(combined, 1, 'standard', [0, 0, 0, 0], keys)], at)
  sample(0)
  assert.equal(sample(1, 14)?.direction, 'left')
  assert.equal(sample(750, 14)?.direction, null)
  assert.equal(sample(765)?.direction, null)
  assert.equal(sample(820, 14)?.direction, 'left')
})
test('raw dual-stick button positions map controls correctly even without an axes[9] hat', () => {
  const left = pad('057e-2006', 0, '', [0.9, 0, 0, 0], [4, 6, 8, 10, 13, 14], 22)
  const right = pad('057e-2007', 1, '', [0, 0, 0, 1], [0, 3, 5, 7, 9, 11], 22)
  const state = readPads([right, left])!
  assert.deepEqual(
    [...state.held].sort((a, b) => a - b),
    [0, 2, 4, 5, 6, 7, 8, 9, 10, 11, 13, 14],
  )
  assert.ok(state.left!.x > 0.8 && state.left!.y === 0)
  assert.deepEqual(vec(state.right), [0, 1000])
})

test('quick buys, shop and board fire once on press and menu actions suppress combat', () => {
  const r = new PadReader()
  const sample = (...keys: number[]) => r.read([pad(combined, 1, 'standard', [0, 0, 0, 0], keys)], 0)!
  sample()
  assert.equal(padMenuAction(sample(8)), 'first')
  assert.equal(padMenuAction(sample(8)), null)
  assert.equal(padMenuAction(sample(10)), 'second')
  assert.equal(padMenuAction(sample(9)), 'shop')
  assert.equal(padMenuAction(sample(9), 'shop'), 'browse')
  assert.equal(padMenuAction(sample(0), 'shop'), 'close')
  assert.equal(padMenuAction(sample(1), 'shop'), 'browse')
  assert.equal(padMenuAction(sample(7), 'shop'), 'browse')
  assert.equal(padMenuAction(sample(8), 'shop'), 'browse')
  assert.equal(padMenuAction(sample(9), 'shop'), 'close')
  assert.equal(padMenuAction(sample(11)), 'board')
  assert.equal(padMenuAction(sample(11), 'score'), 'browse')
  sample()
  assert.equal(padMenuAction(sample(11), 'score'), 'close')
})
test('the controller uses the existing buy button only while a current offer is visible and enabled', () => {
  const bought: number[] = []
  const quick = [0, 1].map((i) => ({
    hidden: false,
    disabled: false,
    dataset: { buy: 'milk' },
    click() {
      bought.push(i)
    },
  }))
  const host = {
    querySelectorAll: () => quick,
    querySelector: () => null,
  } as unknown as HTMLElement
  const controls = new PadShop(host, host)
  controls.quickBuy(1)
  quick[0].disabled = true
  controls.quickBuy(0)
  quick[1].hidden = true
  controls.quickBuy(1)
  quick[0].disabled = false
  controls.quickBuy(0)
  quick[0].dataset.buy = ''
  controls.quickBuy(0)
  assert.deepEqual(bought, [1, 0])
})

test('Switch and paired Joy-Cons share physical menu slots and A attacks while B cancels', () => {
  for (const layout of ['switch', 'pair'] as const) {
    assert.deepEqual(faceLabels(layout), ['B', 'A', 'Y', 'X'])
    assert.deepEqual(
      [0, 1, 2, 3].map((key) => canonical(layout, key)),
      [1, 0, 2, 3],
    )
    assert.equal(glyphs(layout).attack, 'ZR / A')
    assert.equal(glyphs(layout).cancel, 'B')
  }
  assert.deepEqual(menuKeys('pair'), menuKeys('switch'))
  assert.deepEqual(faceLabels('generic'), ['A', 'B', 'X', 'Y'])
  assert.deepEqual(faceLabels('sony'), ['×', '○', '□', '△'])
})

const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/'
const safari = mac + '605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'
const chrome = mac + '537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'
const padFace: [number, number, number, number] = [3, 2, 0, 1] // raw A, B, X, Y

test('calibration starts neutral, rejects chords and repeats, and saves only a complete permutation', () => {
  const session = new FaceCalibration(1)
  for (const mask of [1, 0, 3, 2, 0]) assert.equal(session.press(mask), undefined)
  assert.equal(session.step, 0)
  for (const mask of [8, 8, 0, 8, 0, 4, 0, 1, 0]) assert.equal(session.press(mask), undefined)
  assert.equal(session.step, 3)
  assert.deepEqual(session.press(2), padFace)
  for (const invalid of [null, '0123', [0, 1, 2], [0, 1, 1, 3], [0, 1, 2, 4], [0, 1, 2, '3']])
    assert.equal(validFace(invalid), false)
})

test('a combined Joy-Con calibration stays off Pro, generic, Sony and separately reported devices', () => {
  const options = { padFace, padFaceProfile: 'joycon' as const, userAgent: safari }
  const held = (id: string) => [...readPads([pad(id, 0, 'standard', [], [3])], undefined, options)!.held]
  assert.deepEqual(held(combined), [1])
  for (const id of ['Nintendo Switch Pro Controller', 'Xbox', 'DualSense', 'Joy-Con (R)'])
    assert.deepEqual(held(id), [3], id)
  for (const browser of ['Chrome', 'Chromium', 'CriOS', 'Edg', 'OPR', 'Firefox', 'FxiOS']) {
    const device = pad(combined, 0, 'standard', [], [0])
    assert.deepEqual([...readPads([device], undefined, { userAgent: mac + browser })!.held], [0])
  }
})

test('combined Joy-Con reports normalize each physical B, A, Y, X before menu and combat input', () => {
  const actions = ['cancel', 'attack', 'last', 'push']
  for (const [options, rawBySlot] of [
    [{}, [0, 1, 2, 3]],
    [{ userAgent: chrome }, [0, 1, 2, 3]],
    [{ userAgent: safari }, [2, 0, 3, 1]],
    [{ userAgent: safari, padFace }, [2, 3, 1, 0]],
  ] as const) {
    const reader = new PadReader()
    reader.read([pad(combined)], 0, options)
    for (const [slot, button] of rawBySlot.entries()) {
      const device = pad(combined, 0, 'standard', [], [button])
      const frame = reader.read([device], 32 * slot + 16, options)!
      assert.deepEqual([...frame.held], [slot])
      assert.deepEqual([...frame.pressed], [slot])
      assert.deepEqual(
        [...frame.triggered].map((key) => padButtons[key]),
        [actions[slot]],
      )
      reader.read([pad(combined)], 32 * slot + 32, options)
    }
  }
})

test('upright right Joy-Con X and Y retain their legacy swap alone and in a pair', () => {
  const left = pad('Joy-Con (L)', 0, '', [0, 0], [], 22)
  for (const swapXY of [false, true]) {
    for (const [button, letter] of [
      [2, 'X'],
      [3, 'Y'],
    ] as const) {
      const right = pad('Joy-Con (R)', 1, '', [0, 0], [swapXY ? 5 - button : button], 22)
      for (const devices of [[right], [left, right]]) {
        const state = readPads(devices, undefined, { swapXY })!
        const keys = menuKeys(state.layout)
        assert.deepEqual([...state.held], [letter === 'X' ? keys.order : keys.inventory])
        const action = padButtons[canonical(state.layout, [...state.held][0])!]!
        assert.equal(glyphs(state.layout)[action], letter)
      }
    }
  }
})

test('horizontal Joy-Con exchanges only X and Y, never B, the left half or the stick axes', () => {
  for (const swapXY of [false, true]) {
    for (let i = 0; i < 4; i++) {
      const l = raw(true, 2, [i]),
        r = raw(false, 4, [i])
      const a = readPads([l], undefined, { swapXY })!,
        b = readPads([r], undefined, { swapXY })!
      const pair = readPads([l, r], undefined, { swapXY })!
      assert.deepEqual([...a.held], [i])
      const key = (swapXY ? [0, 3, 2, 1] : [0, 1, 2, 3])[i]
      assert.deepEqual([...b.held], [key])
      assert.deepEqual([...pair.held], [[14, 13, 12, 15][i], [1, 3, 0, 2][key]])
      assert.deepEqual(vec(b.left), [0, 1000])
    }
  }
})

test('legacy X/Y swap affects generic pads but leaves Sony buttons unchanged', () => {
  for (const name of ['Xbox', 'DualSense']) {
    for (const button of [2, 3]) {
      const state = [pad(name, 0, 'standard', [], [button])]
      assert.deepEqual([...readPads(state)!.held], [button])
      const swapped = readPads(state, undefined, { swapXY: true })!
      assert.deepEqual([...swapped.held], [name === 'Xbox' ? 5 - button : button])
    }
  }
})

test('remapping a held X to A cannot attack or confirm until release', () => {
  const reader = new PadReader()
  const options = { padFace }
  const held = [pad(combined, 0, 'standard', [], [3])]
  reader.read([pad(combined)], 0)
  assert.deepEqual([...reader.read(held, 16)!.triggered], [3])
  for (const time of [32, 48]) {
    const frame = reader.read(held, time, options)!
    assert.equal(frame.held.size + frame.pressed.size + frame.triggered.size + frame.combat.size, 0)
  }
  reader.read([pad(combined)], 64, options)
  const tap = reader.read(held, 80, options)!
  assert.deepEqual([...tap.pressed], [1])
  assert.deepEqual([...tap.triggered], [0])
})

test('a fresh press on the first frame after a touchscreen calibration uses the new letters', () => {
  const reader = new PadReader()
  reader.read([pad(combined)], 0)
  const tap = reader.read([pad(combined, 0, 'standard', [], [2])], 16, {
    padFace: [2, 0, 1, 3],
  })!
  assert.deepEqual([...tap.pressed], [1])
  assert.deepEqual([...tap.triggered], [0])
})
