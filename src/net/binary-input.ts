import { REROLLS, stages } from '../sim/augments.ts'
import { allowSignal } from '../sim/signals.ts'
import { stickerIds } from '../sim/stickers.ts'
import type { Action, ActionType, Input, Slot, Vec } from '../sim/types.ts'
import type { Reader, Writer } from './binary-io.ts'
import { actions, itemIds, signals } from './vocabulary.ts'

// The first five bits describe an order. Each social bit is a standalone input.
const MOVE = 1,
  GO = 2,
  ACTION = 4,
  AIM = 8,
  TARGET = 16
const SIGNAL = 32,
  STICKER = 64,
  AUTO_EMOTE = 128
const maxTarget = 0x7fffffff
const maxLength = 1.00001 // same tolerance as server validation
const deadZone = 0.02 // Orders and OnlineSession
const deadZoneSteps = deadZone * 127

/** The two signed wire bytes, x in the low byte. Zero always means release. */
export function moveKey({ x, z }: Vec): number {
  const length = Math.hypot(x, z)
  if (!Number.isFinite(x) || !Number.isFinite(z) || length > maxLength) throw Error('Invalid stick')
  if (length <= deadZone) return 0
  let qx = Math.round(x * 127)
  let qz = Math.round(z * 127)
  // A live stick just past the threshold can round back into the dead zone.
  // Leave room for half a quantization step on both axes.
  if (qx * qx + qz * qz <= deadZoneSteps ** 2) {
    const scale = (deadZoneSteps + Math.SQRT1_2) / length
    qx = Math.round(x * scale)
    qz = Math.round(z * scale)
  }
  return (qx & 255) | ((qz & 255) << 8)
}

function readMove(r: Reader): Vec {
  const x = (r.byte() << 24) >> 24
  const z = (r.byte() << 24) >> 24
  const length = Math.hypot(x, z)
  if (length > 127) {
    // Accept a rounded diagonal only if its half-step cell touches the unit disk.
    const dx = Math.max(0, Math.abs(x) - 0.5)
    const dz = Math.max(0, Math.abs(z) - 0.5)
    if (x === -128 || z === -128 || Math.hypot(dx, dz) > 127 * maxLength) throw Error('Invalid stick')
    return { x: x / length, z: z / length }
  }
  return { x: x / 127, z: z / 127 }
}

function checkFlags(flags: number) {
  if (flags === SIGNAL || flags === STICKER || flags === AUTO_EMOTE) return
  if (
    !flags ||
    flags & (SIGNAL | STICKER | AUTO_EMOTE) ||
    (flags & MOVE && flags & GO) ||
    (flags & (AIM | TARGET) && !(flags & ACTION))
  )
    throw Error('Invalid input flags')
}

const aimed = ['aim', 'target']
const fields: Record<ActionType, readonly string[]> = {
  attack: aimed,
  last: aimed,
  push: aimed,
  spell: aimed,
  active: aimed,
  skill: [...aimed, 'slot'],
  lock: ['target'],
  heal: [],
  recall: [],
  stop: [],
  buy: ['item'],
  sell: ['index'],
  swap: ['index', 'from', 'item'],
  augment: ['level', 'slot', 'roll'],
  reroll: ['level', 'roll'],
}

function checkAction(a: Action) {
  const allowed = fields[a.type]
  for (const key in a) if (key !== 'type' && !allowed.includes(key)) throw Error('Invalid action field')
  if (a.type === 'lock' && a.target === undefined) throw Error('Missing lock target')
  if (a.target !== undefined && a.target > maxTarget) throw Error('Invalid target')
  if (a.slot !== undefined && a.slot > 2) throw Error('Invalid slot')
  if (a.index !== undefined && a.index > 5) throw Error('Invalid inventory index')
  if (a.type === 'augment' || a.type === 'reroll') {
    if (!stages.some((s) => s.level === a.level)) throw Error('Invalid offer level')
    if (a.type === 'reroll' && (a.roll === undefined || a.roll >= REROLLS)) throw Error('Invalid reroll')
    if (a.roll !== undefined && a.roll > REROLLS) throw Error('Invalid offer roll')
  }
}

export function writeInput(w: Writer, input: Input): void {
  const { move, go, action, signal, sticker, autoEmote } = input
  const flags =
    (move !== undefined ? MOVE : 0) |
    (go !== undefined ? GO : 0) |
    (action !== undefined ? ACTION : 0) |
    (action?.aim !== undefined ? AIM : 0) |
    (action?.target !== undefined ? TARGET : 0) |
    (signal !== undefined ? SIGNAL : 0) |
    (sticker !== undefined ? STICKER : 0) |
    (autoEmote !== undefined ? AUTO_EMOTE : 0)
  checkFlags(flags)
  w.byte(flags)
  if (signal !== undefined) {
    if (!allowSignal(signal)) throw Error('Invalid signal')
    w.enum(signals, signal.id)
    if (signal.id === 'beacon') w.point(signal.at!)
    if (signal.id === 'enemySpell') w.uint(signal.target!)
    return
  }
  if (sticker !== undefined) return w.enum(stickerIds, sticker)
  if (autoEmote !== undefined) return w.bool(autoEmote)
  if (move !== undefined) {
    const key = moveKey(move)
    w.byte(key & 255)
    w.byte(key >> 8)
  }
  if (go !== undefined) w.point(go)
  if (action === undefined) return
  const { type } = action
  w.enum(actions, type)
  checkAction(action)
  if (type === 'skill' || type === 'augment') w.byte(action.slot!)
  if (type === 'augment' || type === 'reroll') {
    w.byte(action.level!)
    w.byte(action.roll === undefined ? 255 : action.roll)
  }
  if (type === 'sell' || type === 'swap') w.byte(action.index!)
  if (type === 'swap') w.enum(itemIds, action.from!)
  if (type === 'buy' || type === 'swap') w.enum(itemIds, action.item!)
  if (action.aim !== undefined) w.point(action.aim)
  if (action.target !== undefined) w.uint(action.target)
}

export function readInput(r: Reader): Input {
  const flags = r.byte()
  checkFlags(flags)
  if (flags === SIGNAL) {
    const id = r.enum(signals)
    if (id === 'enemySpell') {
      const target = r.uint(maxTarget)
      if (!target) throw Error('Invalid signal target')
      return { signal: { id, target } }
    }
    return { signal: id === 'beacon' ? { id, at: r.point() } : { id } }
  }
  if (flags === STICKER) return { sticker: r.enum(stickerIds) }
  if (flags === AUTO_EMOTE) return { autoEmote: r.bool() }
  const input: Input = {}
  if (flags & MOVE) input.move = readMove(r)
  if (flags & GO) input.go = r.point()
  if (flags & ACTION) {
    const type = r.enum(actions)
    const action: Action = { type }
    if (type === 'skill' || type === 'augment') action.slot = r.byte() as Slot
    if (type === 'augment' || type === 'reroll') {
      action.level = r.byte()
      const roll = r.byte()
      if (roll !== 255) action.roll = roll
    }
    if (type === 'sell' || type === 'swap') action.index = r.byte()
    if (type === 'swap') action.from = r.enum(itemIds)
    if (type === 'buy' || type === 'swap') action.item = r.enum(itemIds)
    if (flags & AIM) action.aim = r.point()
    if (flags & TARGET) action.target = r.uint(maxTarget)
    checkAction(action)
    input.action = action
  }
  return input
}
