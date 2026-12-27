import { stick, type Key, type Point } from './input.ts'
import { faceMap, type FaceProfile, type PadFace, type PadOptions } from './pad-face.ts'

export type PadLayout = 'generic' | 'sony' | 'switch' | 'pair' | 'left' | 'right'
type Side = 'left' | 'right'
type Hint =
  | Key
  | 'cancel'
  | 'quickBuy1'
  | 'quickBuy2'
  | 'shop'
  | 'board'
  | 'ok'
  | 'back'
  | 'order'
  | 'inventory'
  | 'prev'
  | 'next'
export type PadGlyphs = Record<Hint, string>
const generic: PadGlyphs = {
  attack: 'RT / A',
  q: 'RB',
  e: 'LB',
  r: 'LT',
  last: 'X',
  push: 'Y',
  cancel: 'B',
  spell: '↑',
  heal: '↓',
  recall: '←',
  active: '→',
  quickBuy1: 'View',
  quickBuy2: 'L3',
  shop: 'Menu',
  board: 'R3',
  ok: 'A',
  back: 'B',
  order: 'Y',
  inventory: 'X',
  prev: 'LB',
  next: 'RB',
}
const sony: PadGlyphs = {
  ...generic,
  attack: 'R2 / ×',
  q: 'R1',
  e: 'L1',
  r: 'L2',
  last: '□',
  push: '△',
  cancel: '○',
  quickBuy1: 'Share',
  shop: 'Options',
  ok: '×',
  back: '○',
  order: '△',
  inventory: '□',
  prev: 'L1',
  next: 'R1',
}
const nintendo: PadGlyphs = {
  ...generic,
  attack: 'ZR / A',
  q: 'R',
  e: 'L',
  r: 'ZL',
  last: 'Y',
  push: 'X',
  cancel: 'B',
  quickBuy1: '−',
  shop: '+',
  ok: 'A',
  back: 'B',
  order: 'X',
  inventory: 'Y',
  prev: 'L',
  next: 'R',
}
// The arrows here are printed on the keys of the left Joy-Con. In a
// sideways grip the button marked ← sits at the bottom of the diamond.
const left: PadGlyphs = {
  attack: '←',
  q: '↓',
  e: '↑',
  r: '→',
  spell: 'SL',
  heal: 'SR',
  cancel: 'SR',
  last: 'ZL+↑',
  push: 'ZL+→',
  recall: 'ZL+←',
  active: 'ZL+↓',
  quickBuy1: '−',
  quickBuy2: 'L3',
  shop: 'L',
  board: 'ZL+SL',
  ok: '↓',
  back: '←',
  order: '→',
  inventory: '↑',
  prev: 'SL',
  next: 'SR',
}
const right: PadGlyphs = {
  attack: 'A',
  q: 'X',
  e: 'B',
  r: 'Y',
  spell: 'SL',
  heal: 'SR',
  cancel: 'SR',
  last: 'ZR+B',
  push: 'ZR+Y',
  recall: 'ZR+A',
  active: 'ZR+X',
  quickBuy1: 'R',
  quickBuy2: 'R3',
  shop: '+',
  board: 'ZR+SL',
  ok: 'A',
  back: 'B',
  order: 'X',
  inventory: 'Y',
  prev: 'SL',
  next: 'SR',
}
const labels = { generic, sony, switch: nintendo, pair: nintendo, left, right }
export const glyphs = (layout: PadLayout) => labels[layout]
export const single = (layout: PadLayout): layout is Side => layout === 'left' || layout === 'right'
const fullSwitch = (layout: PadLayout) => layout === 'switch' || layout === 'pair'

// The monitor is positional. Combat actions can change independently.
export function faceLabels(layout: PadLayout) {
  const g = glyphs(layout)
  if (single(layout)) return [g.attack, g.q, g.e, g.r]
  return fullSwitch(layout) ? [g.back, g.ok, g.inventory, g.order] : [g.ok, g.back, g.inventory, g.order]
}

export function profile(id: string): Exclude<PadLayout, 'pair'> {
  if (/joy[ -]?con|nintendo|057e|pro controller/i.test(id)) {
    const l = /joy[ -]?con\s*\(?\s*(?:left|l)\b|\b(?:0x)?2006\b/i.test(id)
    const r = /joy[ -]?con\s*\(?\s*(?:right|r)\b|\b(?:0x)?2007\b/i.test(id)
    if (l !== r && !/\bl\s*[/+&]\s*r\b|\bleft\s*[/+&]\s*right\b/i.test(id)) return l ? 'left' : 'right'
    return 'switch'
  }
  return /dualsense|dualshock|playstation|sony|054c/i.test(id) ? 'sony' : 'generic'
}

// Use only the Gamepad API. No WebHID permission, device pairing or
// persistent controller identifiers are necessary.
export interface PadDevice {
  readonly id?: string
  readonly index: number
  readonly mapping?: string
  readonly connected: boolean
  readonly axes: readonly number[]
  readonly buttons: readonly Pick<GamepadButton, 'pressed' | 'value'>[]
  readonly vibrationActuator?: Pick<GamepadHapticActuator, 'playEffect'> | null
}
export interface PadSample {
  layout: PadLayout
  identity: string
  devices: PadDevice[]
  left: Point | null
  right: Point | null
  held: Set<number>
  faceProfile?: FaceProfile
  face: PadFace
}

function down(p: PadDevice, i: number) {
  const button = p.buttons[i]
  return !!button && (button.pressed || button.value > 0.55)
}
// Read the unmodified face switches from this frame's existing sample.
// In a two-report pair only the right half carries letters.
export function rawFaceMask(pad: PadSample) {
  const source = pad.layout === 'pair' ? pad.devices[1] : pad.devices[0]
  let mask = 0
  for (let i = 0; i < 4; i++) if (down(source, i)) mask |= 1 << i
  return mask
}
function thumb(p: PadDevice, i = 0) {
  const x = p.axes[i],
    y = p.axes[i + 1]
  return stick(Number.isFinite(x) ? x : 0, Number.isFinite(y) ? y : 0)
}

// A simple HID report uses eight evenly spaced positions from -1 (north)
// to +1 (northwest). Chrome reports neutral outside that range. Some
// adapters zero-fill unused axes, so zero must never generate motion.
export function hat(value: number | undefined): Point | null {
  if (value === undefined || !Number.isFinite(value) || Math.abs(value) > 1.01 || Math.abs(value) < 0.09)
    return null
  const direction = Math.round((value + 1) * 3.5)
  return stick([0, 1, 1, 1, 0, -1, -1, -1][direction], [-1, -1, 0, 1, 1, 1, 0, -1][direction])
}
function turn(v: Point | null, clockwise: boolean) {
  if (!v) return null
  return clockwise ? { x: -v.y || 0, y: v.x || 0 } : { x: v.y || 0, y: -v.x || 0 }
}

// Order in a sideways grip: bottom, right, left, top. Values are the
// corresponding indices on a standard, upright dual-stick gamepad.
const faces = { left: [14, 13, 12, 15], right: [1, 3, 0, 2] }
const nintendoSlots = [1, 0, 3, 2] // B A Y X in the A B X Y tuple
const rightSlots = [0, 2, 1, 3] // A X B Y when held sideways

function uprightReport(p: PadDevice) {
  return p.mapping !== 'standard' && p.axes.length <= 9 && p.buttons.length >= 17
}
function report(layout: PadLayout, p: PadDevice): FaceProfile | undefined {
  if (layout === 'switch') return /joy[ -]?con/i.test(p.id || '') ? 'joycon' : 'switch'
  if (layout === 'pair' || layout === 'right') return uprightReport(p) ? 'upright' : 'sideways'
  if (layout === 'generic') return 'generic'
}
function readHalf(p: PadDevice, side: Side, face: PadFace) {
  const l = side === 'left'
  const standard = p.mapping === 'standard'
  const rawHat = !standard && p.axes.length > 9
  // Chromium has already turned standard individual controllers sideways.
  // The simple HID hat is also sideways. Bare analog axes are upright.
  const analog = thumb(p, !l && !standard && thumb(p, 2) ? 2 : 0)
  const pov = rawHat ? hat(p.axes[9]) : null
  const sideways = pov || (standard ? analog : turn(analog, !l))
  const upright = pov || standard ? turn(sideways, l) : analog
  const held = new Set<number>()
  const uprightButtons = uprightReport(p)
  for (let i = 0; i < 4; i++) {
    const key = l ? (uprightButtons ? faces.left[i] : i) : face[rightSlots[i]]
    if (down(p, key)) held.add(i)
  }
  if (down(p, uprightButtons ? (l ? 18 : 20) : 4)) held.add(4) // SL
  if (down(p, uprightButtons ? (l ? 19 : 21) : 5)) held.add(5) // SR
  // Single horizontal standard controllers expose shoulder as Back and
  // their own plus/minus as Start. Raw HID exposes L/R at 14 and ZL/ZR at 15.
  if (down(p, standard ? 8 : uprightButtons ? (l ? 4 : 5) : 14)) held.add(6)
  if (down(p, standard || uprightButtons ? (l ? 6 : 7) : 15)) held.add(7)
  if (down(p, standard ? 9 : l ? 8 : 9)) held.add(9)
  if (down(p, standard || l ? 10 : 11)) held.add(10)
  return { sideways, upright, held }
}

function read(layout: PadLayout, devices: PadDevice[], options: PadOptions): PadSample {
  const p = devices[0]
  const faceProfile = report(layout, devices[1] ?? p)
  const face = faceMap(faceProfile, options)
  const identity = [layout, faceProfile, ...devices.map((d) => d.index)].join('/')
  const sample = { layout, identity, devices, faceProfile, face }
  if (single(layout)) {
    const half = readHalf(p, layout, face)
    return { ...sample, left: half.sideways, right: null, held: half.held }
  }
  const held = new Set<number>()
  if (layout === 'pair') {
    const a = readHalf(p, 'left', face),
      b = readHalf(devices[1], 'right', face)
    for (const side of ['left', 'right'] as const) {
      const l = side === 'left',
        h = l ? a : b
      for (const i of h.held) {
        if (i < 4) held.add(faces[side][i])
        if (i === 6) held.add(l ? 4 : 5)
        if (i === 7) held.add(l ? 6 : 7)
        if (i === 9) held.add(l ? 8 : 9)
        if (i === 10) held.add(l ? 10 : 11)
      }
    }
    return { ...sample, left: a.upright, right: b.upright, held }
  }
  for (let i = 0; i < 4; i++) {
    const raw = face[layout === 'switch' ? nintendoSlots[i] : i]
    if (down(p, raw)) held.add(i)
  }
  for (let i = 4; i < 16; i++) if (down(p, i)) held.add(i)
  return { ...sample, left: thumb(p), right: thumb(p, 2), held }
}

export function readPads(
  slots: ArrayLike<PadDevice | null>,
  current?: string,
  options: PadOptions = {},
): PadSample | null {
  let l: PadDevice | undefined, r: PadDevice | undefined
  const inputs: PadSample[] = []
  for (let i = 0; i < slots.length; i++) {
    const p = slots[i]
    if (!p?.connected) continue
    const layout = profile(p.id || '')
    if (layout === 'left') l ??= p
    else if (layout === 'right') r ??= p
    else inputs.push(read(layout, [p], options))
  }
  if (l && r) inputs.unshift(read('pair', [l, r], options))
  else if (l || r) inputs.push(read(l ? 'left' : 'right', [l || r!], options))
  const previous = inputs.find((p) => p.identity === current)
  const active = (p: PadSample) => p.held.size > 0 || !!p.left || !!p.right
  if (previous && active(previous)) return previous
  return inputs.find(active) ?? previous ?? inputs[0] ?? null
}

// Keep a stable canonical button number for as long as a physical switch
// is held. In particular, letting go of a modifier must never cast a spell.
export function canonical(layout: PadLayout, key: number, shifted = false): number | undefined {
  if (fullSwitch(layout) && (key === 0 || key === 1)) return 1 - key
  if (!single(layout)) return key
  const l = layout === 'left'
  if (shifted) return [14, 15, 2, 3, 11, 1][key]
  return [0, 5, 4, 6, 12, 13, l ? 9 : 8, undefined, undefined, l ? 8 : 9, 10][key]
}

// Non-combat buttons refer to the physical pad, not canonical cast numbers.
export function menuKeys(layout: PadLayout) {
  if (layout === 'right')
    return {
      ok: 0,
      back: 2,
      order: 1,
      inventory: 3,
      shop: 9,
      board: -1,
      trigger: -1,
    }
  const nintendo = fullSwitch(layout) || layout === 'left'
  return {
    ok: nintendo ? 1 : 0,
    back: nintendo ? 0 : 1,
    order: 3,
    inventory: 2,
    shop: layout === 'left' ? 6 : 9,
    board: single(layout) ? -1 : 11,
    trigger: single(layout) ? -1 : 7,
  }
}
