import { randomBytes, randomInt } from 'node:crypto'
import type { Room } from '../src/net/api.ts'
import { encodeReply as encode, type Command, type Failure } from '../src/net/protocol.ts'
import { SignalBudget, signalFits } from '../src/sim/signals.ts'
import { HERO_IDS, LANES } from '../src/sim/types.ts'
import type { Action, Frame, HeroId, Input, Lane, Mode, Options, PickConfig, Team } from '../src/sim/types.ts'
import { Snapshots } from './snapshots.ts'
import { Audience } from './audience.ts'
import type { Channel } from '../src/broadcast/types.ts'

export interface Engine {
  world: Frame
  players: number[]
  view(team: Team): Frame
  input(id: number, cmd: Input): void
  setBot(id: number, enabled: boolean): void
  step(): void
}
export type Factory = (options: Options) => Engine

export interface Peer {
  send(data: string): void
  buffered(): number
  close(): void
}
type Seat = {
  pick: PickConfig
  key: string
  token: string
  peer?: Peer
  ready: boolean
  until: number
  id: number
  tick: number
  ack: number
  signalBudget: SignalBudget
  queue: Array<{ seq: number; input: Input; interrupt?: Input }>
}
type Table = {
  code: string
  mode: Mode
  seats: Seat[]
  host: string
  banned: HeroId[]
  expires: number
  viewerUntil?: number
  game?: Engine
  next: number
  tailUntil?: number
  history: [Snapshots, Snapshots]
  audience: Audience
}

const phase = (t: Table): Room['phase'] =>
  !t.game ? 'lobby' : t.game.world.winner === null ? 'match' : 'finished'
const lanes = (mode: Mode): readonly Lane[] => (mode === 'classic' ? LANES : (['mid'] as const))
const id = (bytes: number) => randomBytes(bytes).toString('base64url')
const lobbyLifetime = 30 * 60_000
const stepMs = 50

function actionGroup(action: Action) {
  switch (action.type) {
    case 'attack':
    case 'last':
    case 'push':
      return 'basic'
    case 'buy':
    case 'sell':
      return 'shop'
    case 'lock':
    case 'stop':
      return 'control'
    default:
      return 'cast'
  }
}

function free(t: Table, p: PickConfig): PickConfig {
  const hero = [p.hero, ...HERO_IDS].find(
    (h) => !t.banned.includes(h) && !t.seats.some((s) => s.pick.hero === h),
  )!
  const choices = lanes(t.mode)
  for (const team of [p.team, (1 - p.team) as Team]) {
    for (const lane of [p.lane, ...choices]) {
      if (choices.includes(lane) && !t.seats.some((s) => s.pick.team === team && s.pick.lane === lane)) {
        return { ...p, team, lane, hero }
      }
    }
  }
  throw new Error('Room capacity invariant')
}

function announce(t: Table, recipient?: Seat) {
  if (!t.seats.some((s) => s.key === t.host && s.peer))
    t.host = (t.seats.find((s) => s.peer) ?? t.seats[0]).key
  const room: Room = {
    code: t.code,
    mode: t.mode,
    host: t.host,
    phase: phase(t),
    banned: t.banned,
    members: t.seats.map((s) => ({ ...s.pick, key: s.key, ready: s.ready, connected: !!s.peer })),
  }
  t.audience.publish(room)
  for (const s of t.seats) {
    if (!s.peer) continue
    // The owner may inspect their saved build. Opponents and the audience
    // should see only public picks, including during a reconnect.
    const members = room.members.map((m) =>
      m.key === s.key ? m : { ...m, build: undefined, runes: undefined },
    )
    s.peer.send(
      encode({
        type: 'room',
        room: { ...room, members },
        key: s.key,
        token: s === recipient ? s.token : undefined,
      }),
    )
  }
}

// Encode once per team. A slow reader skips updates, then automatically
// receives a full frame when its baseline is out of date. Reliable WebSocket
// ordering keeps the common path free of client acknowledgements.
function broadcast(t: Table, now: number, final = false) {
  const game = t.game!
  if (final || game.world.tick % 2 === 0) t.audience.capture(t.code, game.world, now)
  for (const team of [0, 1] as const) {
    const seats = t.seats.filter(
      (s) => s.pick.team === team && s.peer && (final || s.peer.buffered() < 64 * 1024),
    )
    if (!seats.length) continue
    const delta = t.history[team].update(game.view(team))
    const frame = t.history[team].current!
    let message: string | undefined
    for (const s of seats) {
      if (s.tick !== -1 && s.tick === delta.base) {
        // Share the large payload, with only the consumed input sequence per seat.
        message ??= JSON.stringify(delta)
        s.peer!.send(`{"type":"delta","ack":${s.ack},"delta":${message}}`)
      } else {
        s.peer!.send(encode({ type: 'frame', frame, id: s.id, ack: s.ack }))
      }
      s.tick = frame.tick
    }
  }
}

function advance(t: Table, now: number) {
  const game = t.game!
  // Limit catch-up after scheduling stalls. Never let a busy room monopolize
  // the event loop, and never enlarge a physics step.
  for (let n = 0; n < 4 && now >= t.next; n++) {
    t.next += stepMs
    const views: Partial<Record<Team, Frame>> = {}
    for (const s of t.seats) {
      if (!s.peer) continue
      // Orders.tick resolves basic targeting once, after these inputs. Only
      // casts and recall compete for a slot. Stop at the second such edge
      // so neither a later order nor its acknowledgement can jump the queue.
      let cast: Action['type'] | undefined
      while (s.queue.length) {
        const action = s.queue[0].input.action
        const group = action && actionGroup(action)
        if (cast && group === 'cast') break
        const { seq, input, interrupt } = s.queue.shift()!
        if (interrupt) game.input(s.id, interrupt)
        const cmd = { ...input }
        if (action) {
          if (group === 'cast') cast = action.type
          // A repeat in this same batch must not undo a just-started recall.
          // Explicit movement still reaches the engine and can cancel it.
          if (cast === 'recall' && group === 'basic') delete cmd.action
          const target = cmd.action?.target
          if (target) {
            const view = (views[s.pick.team] ??= game.view(s.pick.team))
            if (!view.units.some((u) => u.id === target)) delete cmd.action
          }
        }
        if (cmd.action || cmd.move || cmd.go || cmd.signal) game.input(s.id, cmd)
        s.ack = seq
      }
    }
    game.step()
    if (game.world.winner !== null) {
      t.expires = now + 60_000
      t.tailUntil = now + 10_000
      // The tape holds even ticks and a possible odd terminal tick.
      t.next = now + (game.world.tick % 2 ? stepMs : 2 * stepMs)
      announce(t)
      broadcast(t, now, true)
      return
    }
    broadcast(t, now)
  }
  if (t.next <= now) t.next = now + stepMs
}

export class Rooms {
  private tables = new Map<string, Table>()
  private audience = new Audience()
  private links = new Map<Peer, { table: Table; seat: Seat }>()
  private factory: Factory

  constructor(factory: Factory) {
    this.factory = factory
  }
  linked(peer: Peer) {
    return this.links.has(peer) || this.audience.has(peer)
  }
  directory(): Channel[] {
    return [...this.tables.values()].map((t) => ({
      code: t.code,
      mode: t.mode,
      phase: phase(t),
      players: t.seats.filter((s) => s.peer).length,
    }))
  }
  private drop(code: string) {
    this.tables.delete(code)
    this.audience.remove(code)
  }

  private create(mode: Mode, now: number) {
    let code: string
    do {
      code = String(randomInt(10000)).padStart(4, '0')
    } while (this.tables.has(code))
    const table: Table = {
      code,
      mode,
      audience: this.audience,
      seats: [],
      host: '',
      banned: [],
      next: 0,
      expires: now + lobbyLifetime,
      history: [new Snapshots(), new Snapshots()],
    }
    this.tables.set(code, table)
    return table
  }

  private attach(peer: Peer, table: Table, seat: Seat) {
    const old = seat.peer
    if (old) {
      // A network switch can leave the old transport half-open. Revoke its
      // authority before closing it, including for late close callbacks.
      this.links.delete(old)
      old.close()
    }
    seat.peer = peer
    seat.queue = []
    seat.tick = -1
    this.links.set(peer, { table, seat })
    announce(table, seat)
    if (table.game) {
      const game = table.game
      if (phase(table) === 'match') game.setBot(seat.id, false)
      // A rejoining seat needs the just-restored hero, without advancing the
      // other same-team players' shared history a second time this tick.
      const history = new Snapshots()
      history.update(game.view(seat.pick.team))
      const frame = history.current!
      peer.send(encode({ type: 'frame', frame, id: seat.id, ack: seat.ack }))
      seat.tick = frame.tick
    }
  }

  disconnect(peer: Peer, now: number, leave = false) {
    this.audience.leave(peer)
    const link = this.links.get(peer)
    if (!link) return
    this.links.delete(peer)
    const { table: t, seat: s } = link
    s.peer = undefined
    s.ready = false
    s.until = leave ? 0 : now + (t.game ? 90_000 : 20_000)
    if (leave) s.token = ''
    if (phase(t) === 'match') t.game!.setBot(s.id, true)
    this.prune(t, now)
  }

  private prune(t: Table, now: number) {
    for (const s of t.seats) if (!s.peer && s.until <= now) s.token = ''
    if (!t.game) t.seats = t.seats.filter((s) => s.token)
    if (!t.seats.some((s) => s.peer || s.token)) {
      // Keep the delayed ending even when the last player closes the tab.
      if (phase(t) === 'lobby' || (phase(t) === 'match' && !this.needed(t, now))) this.drop(t.code)
    } else announce(t)
  }

  private needed(t: Table, now: number) {
    if (t.seats.some((s) => s.peer || s.token)) return true
    // A TV can briefly have no active socket during a delay switch or a
    // Wi-Fi handover. Only extend games that actually had a viewer.
    if (this.audience.watching(t.code)) t.viewerUntil = now + 12_000
    return (t.viewerUntil ?? 0) > now
  }

  private expire(t: Table, code: Failure) {
    this.drop(t.code)
    for (const s of t.seats)
      if (s.peer) {
        this.links.delete(s.peer)
        s.peer.send(encode({ type: 'error', code }))
      }
  }

  update(now: number) {
    for (const t of this.tables.values()) {
      try {
        if (t.expires <= now) {
          this.expire(t, 'expired')
          continue
        }
        if (t.seats.some((s) => !s.peer && s.token && s.until <= now)) {
          this.prune(t, now)
          if (!this.tables.has(t.code)) continue
        }
        if (phase(t) === 'match' && t.next <= now) {
          if (!this.needed(t, now)) this.drop(t.code)
          else advance(t, now)
        }
      } catch (err) {
        console.error('Match stopped', err)
        this.expire(t, 'offline')
      }
    }
    this.audience.update(now)
    let next = Infinity
    for (const t of this.tables.values()) {
      next = Math.min(next, t.expires)
      for (const s of t.seats) if (!s.peer && s.token) next = Math.min(next, s.until)
      if (!t.game) continue
      if (t.game.world.winner === null) {
        next = Math.min(next, t.next)
      } else if (t.tailUntil !== undefined) {
        // Tape.at advances on wall time only after the terminal step.
        // Wake even without viewers at +10s to trim its retained frames.
        if (now < t.tailUntil) {
          const interval = 2 * stepMs
          if (t.next <= now) t.next += (Math.floor((now - t.next) / interval) + 1) * interval
          next = Math.min(next, t.tailUntil)
          if (this.audience.watching(t.code)) next = Math.min(next, t.next)
        } else {
          t.tailUntil = undefined
          // Auto-follow holds the final report for five more seconds.
          t.next = this.audience.watching(t.code) ? now + 5000 : Infinity
          next = Math.min(next, t.next)
        }
      } else if (t.next > now) next = Math.min(next, t.next)
    }
    return next
  }

  handle(peer: Peer, c: Command, now: number): Failure | undefined {
    const link = this.links.get(peer)
    if (c.type === 'leave') {
      this.disconnect(peer, now, true)
      return
    }
    if (c.type === 'spectate') return link ? 'invalid' : this.audience.watch(peer, c, now)
    if (this.audience.has(peer)) return 'invalid'
    if (c.type === 'resume') {
      if (link) return 'invalid'
      const table = this.tables.get(c.code)
      const seat = table?.seats.find((s) => s.token === c.token && (s.peer || s.until > now))
      if (!seat || !table) return 'expired'
      this.attach(peer, table, seat)
      return
    }
    if (c.type === 'create' || c.type === 'join') {
      if (link) return 'invalid'
      if (c.type === 'create' && this.tables.size >= 64) return 'full'
      const t = c.type === 'create' ? this.create(c.mode, now) : this.tables.get(c.code)
      if (!t) return 'not-found'
      if (t.game) return 'started'
      if (t.seats.length >= lanes(t.mode).length * 2) return 'full'
      const seat: Seat = {
        key: id(9),
        token: id(24),
        ready: false,
        until: 0,
        id: 0,
        tick: -1,
        ack: 0,
        signalBudget: new SignalBudget(),
        queue: [],
        pick: free(t, { ...c.pick, name: c.pick.name.trim() }),
      }
      t.seats.push(seat)
      this.attach(peer, t, seat)
      return
    }
    if (!link) return 'expired'
    const { table: t, seat: s } = link
    if (c.type === 'input') {
      if (phase(t) !== 'match') return
      const last = s.queue.at(-1)
      if (c.seq <= (last?.seq ?? s.ack)) return
      if (c.input.signal) {
        if (!signalFits(c.input.signal, t.mode)) return 'invalid'
        if (!s.signalBudget.spend(now / 1000)) return 'rate'
      }
      if (c.input.action) {
        // Reserve space for casts even during a burst of attack repeats.
        const group = actionGroup(c.input.action)
        let count = 0
        for (const { input } of s.queue)
          if (input.action && actionGroup(input.action) === group && ++count >= 4) return 'rate'
      }
      // Consecutive stick samples before one 50ms step describe a single
      // desired heading. Actions and signals each keep their own sequence.
      let interrupt: Input | undefined
      if (last && !last.input.action && !last.input.signal && !c.input.action && !c.input.signal) {
        s.queue.pop()
        // A flick released inside one tick still cancels recall and chase.
        // Apply it immediately before its release, with no extra physics step.
        const m = c.input.move
        if (m && Math.hypot(m.x, m.z) <= 0.02) {
          const prev = last.input.move
          interrupt =
            last.input.go || (prev && Math.hypot(prev.x, prev.z) > 0.02) ? last.input : last.interrupt
        }
      }
      s.queue.push({ seq: c.seq, input: c.input, interrupt })
      return
    }
    if (t.game) return 'started'
    switch (c.type) {
      case 'pick': {
        const p = { ...c.pick, name: c.pick.name.trim() }
        if (t.mode === 'duel') p.lane = 'mid'
        if (t.banned.includes(p.hero)) return 'banned'
        if (
          t.seats.some(
            (other) =>
              other !== s &&
              (other.pick.hero === p.hero || (other.pick.team === p.team && other.pick.lane === p.lane)),
          )
        )
          return 'taken'
        s.pick = p
        s.ready = false
        break
      }
      case 'ban':
        if (t.host !== s.key) return 'host'
        if (t.seats.some((other) => other.pick.hero === c.hero)) return 'taken'
        if (t.banned.includes(c.hero)) t.banned = t.banned.filter((h) => h !== c.hero)
        else if (t.banned.length < (t.mode === 'classic' ? 2 : 1)) t.banned.push(c.hero)
        else return 'full'
        break
      case 'ready':
        s.ready = c.ready
        break
      case 'start': {
        if (t.host !== s.key) return 'host'
        if (t.seats.some((other) => other !== s && (!other.ready || !other.peer))) return 'not-ready'
        if ([...this.tables.values()].filter((other) => phase(other) === 'match').length >= 8) return 'full'
        const game = this.factory({
          mode: t.mode,
          players: t.seats.map((seat) => structuredClone(seat.pick)),
          banned: [...t.banned],
          seed: randomInt(1, 2 ** 32),
        })
        t.game = game
        t.seats.forEach((seat, i) => {
          seat.id = game.players[i]
        })
        t.next = now + stepMs
        t.expires = now + 90 * 60_000
        announce(t)
        broadcast(t, now)
        return
      }
    }
    t.expires = now + lobbyLifetime
    announce(t)
  }
}
