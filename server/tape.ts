import { randomInt } from 'node:crypto'
import { encodeReply as encode, type Delta } from '../src/net/protocol.ts'
import type { Delay, Timeline } from '../src/broadcast/types.ts'
import type { Frame, Team, Unit } from '../src/sim/types.ts'
import { Snapshots } from './snapshots.ts'
import { isCooldownSignal } from '../src/sim/signals.ts'

const empty = (): Timeline => ({ gold: [], events: [] })
const delayTicks = 200
const previewTicks = delayTicks - 10
const stepMs = 50

// Event IDs increase monotonically, but each event lingers for many frames.
function needsCapture(events: Frame['events'], lastEvent: number) {
  for (let i = events.length - 1; i >= 0 && events[i].id > lastEvent; i--) {
    const { type } = events[i]
    if (type === 'kill' || type === 'tower' || type === 'objective' || type === 'end') return true
  }
  return false
}

// The observer renders bounties and live kit effects. Augment timers and
// per-target counters must stay out of both the live feed and the replay.
const visibleState = new Set([
  'streak', 'veilAmbush', 'veilReady', 'frogReady', 'rabbitReady', 'littleEcho',
  'roosterCount', 'sigmaAt', 'sigmaBeats', 'dogBites', 'recastUntil2', 'rabbitDashes', 'bottleDrops',
])
const publicUnit = (u: Unit): Unit => {
  let state = u.state
  for (const key in u.state) {
    if (visibleState.has(key)) continue
    state = {}
    for (const k in u.state) if (visibleState.has(k)) state[k] = u.state[k]
    break
  }
  if (state === u.state && !u.build.length && !u.runes.length && !u.recap && !u.offer && u.rerolls === undefined)
    return u
  const publicView: Unit = { ...u, state, build: [], runes: [] }
  delete publicView.recap
  delete publicView.offer
  delete publicView.rerolls
  return publicView
}

type Entry = {
  frame: Frame
  delta: Delta
  add: Timeline
  gold: number
  events: number
  patch?: Uint8Array
  initial?: Uint8Array
}

// An immutable delta and a structurally shared frame per broadcast tick.
// A viewer catching up gets a fresh baseline and only the part of the
// timeline which existed at that tick. The simulation keeps mutating its
// own objects in place, so no references to it may enter this ring.
export class Tape {
  private readonly seed = randomInt(1, 2 ** 32)
  private history = new Snapshots()
  private entries: Entry[] = []
  private tick = -1
  private timeline = empty()
  private nextGold = 0
  private largest = [0, 0]
  private leader?: Team
  private lastEvent = 0
  private unique = 0
  endedAt?: number

  get finalTimeline(): Timeline | undefined {
    if (this.endedAt !== undefined) return this.timeline
  }
  get length() {
    return this.entries.length
  }
  get last() {
    return this.entries.at(-1)
  }

  private record(frame: Frame) {
    const add = empty()
    for (const e of frame.events) {
      if (e.id <= this.lastEvent) continue
      this.lastEvent = e.id
      if (
        e.type === 'kill' ||
        (frame.mode === 'aram' && e.type === 'rune' && e.tag === 'shrine') ||
        e.type === 'tower' ||
        e.type === 'end' ||
        (e.type === 'objective' && (e.tag === 'tyrant' || e.tag === 'overlord'))
      )
        add.events.push(e)
    }
    if (frame.time >= this.nextGold || frame.winner !== null) {
      const total = [0, 0]
      for (const u of frame.roster) if (u.team !== 2) total[u.team] += Math.round(u.score.earned)
      const [blue, red] = total.map(Math.round)
      add.gold.push({ time: frame.time, blue, red })
      this.nextGold = (Math.floor(frame.time / 5) + 1) * 5
      const swing = blue - red
      const lead = swing > 0 ? 0 : 1
      const threshold = frame.mode === 'duel' ? 170 : 500
      this.largest[lead] = Math.max(this.largest[lead], Math.abs(swing))
      // Ignore tiny changes of the lead caused by a single minion.
      if (Math.abs(swing) >= threshold && lead !== this.leader) {
        if (this.leader !== undefined)
          add.events.push({
            type: 'effect',
            tag: 'lead',
            id: --this.unique,
            team: lead,
            time: frame.time,
            x: 0,
            z: 0,
            source: 0,
            target: 0,
            swing,
            comeback: this.largest[1 - lead] >= threshold * 3,
          })
        this.leader = lead
      }
    }
    this.timeline.gold.push(...add.gold)
    this.timeline.events.push(...add.events)
    return add
  }

  capture(world: Frame, now: number) {
    if (world.tick <= this.tick || this.endedAt !== undefined) return
    this.tick = world.tick
    // Keep the latest baseline at or before the delayed playhead, even
    // across a gap. Dense fights can fill all 201 ticks including both ends.
    while (this.entries.length > 1 && this.entries[1].frame.tick <= this.tick - delayTicks)
      this.entries.shift()
    if (world.tick % 2 && world.winner === null && !needsCapture(world.events, this.lastEvent)) return
    // Redact before snapshotting so cached baselines and patches agree.
    // All heroes are present on TV, so sanitize each one just once.
    const units = world.units.map(publicUnit)
    const roster = world.roster.map(hero => units.find(u => u.id === hero.id) ?? publicUnit(hero))
    const events = world.events.filter(e => e.type !== 'signal' || !isCooldownSignal(e.tag))
    const delta = this.history.update({ ...world, units, roster, events })
    const frame = this.history.current!
    const add = this.record(frame)
    this.entries.push({
      frame,
      delta,
      add,
      gold: this.timeline.gold.length,
      events: this.timeline.events.length,
    })
    if (frame.winner !== null) this.endedAt = now
  }

  at(delay: Delay, now: number) {
    return delay ? this.behind(delayTicks, now) : this.last
  }

  ahead(now: number) {
    return this.behind(previewTicks, now)
  }

  private behind(offset: number, now: number) {
    // While playing, only simulation time opens the gate. If the simulation
    // stalls, no elapsed real-world time can release a future position.
    // After a terminal tick only, continue a virtual clock for the last 10s.
    const limit = this.tick - offset
    // During play the delayed baseline is always at the start of the ring.
    let latest: Entry | undefined
    for (const entry of this.entries) {
      const ticks = entry.frame.tick - limit
      if (ticks <= 0 || (this.endedAt !== undefined && now >= this.endedAt + ticks * stepMs)) latest = entry
      else break
    }
    return latest
  }

  next(delay: Delay, now: number, preview = false) {
    if (this.endedAt === undefined || !delay) return Infinity
    let next = Infinity
    for (const entry of this.entries) {
      const age = this.tick - entry.frame.tick
      const at = this.endedAt + (delayTicks - age) * stepMs
      if (at > now && next === Infinity) {
        if (!preview) return at
        next = at
      }
      if (preview && entry.add.events.length) {
        const prepare = this.endedAt + (previewTicks - age) * stepMs
        if (prepare > now) return Math.min(next, prepare)
      }
    }
    return next
  }

  packet(code: string, entry: Entry, base: number) {
    if (base !== -1 && base === entry.delta.base) {
      return (entry.patch ??= encode({
        type: 'broadcast-delta',
        code,
        delta: entry.delta,
        add: entry.add.gold.length || entry.add.events.length ? entry.add : undefined,
      }))
    }
    return (entry.initial ??= encode({
      type: 'broadcast',
      code,
      frame: entry.frame,
      timeline: {
        seed: this.seed,
        gold: this.timeline.gold.slice(0, entry.gold),
        events: this.timeline.events.slice(0, entry.events),
      },
    }))
  }

  trim(now: number) {
    if (this.endedAt !== undefined && now >= this.endedAt + 10_000 && this.entries.length > 1)
      this.entries.splice(0, this.entries.length - 1)
  }
}
