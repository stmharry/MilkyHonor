// All sockets and replica clocks run in one browser page, without a renderer.
// Observe the bytes at WebSocket.send and after Client or Watch handled a message.
import type { Timeline } from '../src/broadcast/types.ts'
import type { Room } from '../src/net/api.ts'
import { Client } from '../src/net/client.ts'
import { decodeCommand, decodeReply, VERSION } from '../src/net/protocol.ts'
import { Watch } from '../src/net/watch.ts'
import { openingGate } from '../src/sim/rules.ts'
import { HERO_IDS, LANES, type Frame, type Mode, type PickConfig, type Session, type Vec } from '../src/sim/types.ts'

const opcodes = ['text', 'input', 'ping', 'pong', 'frame', 'delta', 'broadcast', 'broadcast-delta']
const url = 'ws://' + location.host + '/ws'
const status = document.createElement('pre')
document.body.replaceChildren(status)

function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw Error(message)
}

function packet(data: string | Uint8Array | ArrayBuffer, type: string) {
  const opcode = opcodes.indexOf(type)
  if (typeof data === 'string') return check(opcode < 0, type + ' sent as text')
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data)
  check(
    opcode > 0 && bytes[0] === opcode && bytes[1] === VERSION,
    `${type} has opcode ${bytes[0]} and version ${bytes[1]}`,
  )
}

class Stream {
  name: string
  pick?: PickConfig
  client!: Client
  watch?: Watch
  room?: Room
  session?: Session
  frame!: Frame
  timeline?: Timeline
  socket!: WebSocket
  open = false
  retries = 0
  tick = -1
  last = 0
  maxGap = 0
  baselines = 0
  deltas = 0
  ping = 0
  pongs = 0
  sent = 0
  ack = 0
  pendingAt = 0
  sawBot = false

  constructor(name: string, pick?: PickConfig) {
    this.name = name
    this.pick = pick
  }

  get self() {
    return this.frame.units.find((u) => u.id === this.session!.id)!
  }

  get summary() {
    return `${this.name} tick ${this.tick} ack ${this.ack}/${this.sent}`
  }
}

async function binaryMatch(mode: Mode) {
  const count = mode === 'duel' ? 2 : 10
  const players = Array.from({ length: count }, (_, i) => {
    const name = 'Seat ' + i
    return new Stream(name, {
      name,
      team: i % 2 ? 1 : 0,
      hero: HERO_IDS[i],
      spell: 'flash',
      lane: count === 2 ? 'mid' : LANES[Math.floor(i / 2)],
      runes: ['force'],
    })
  })
  const [blue, red] = players
  const live = new Stream('Live TV')
  const delayed = new Stream('Delayed TV')
  const streams = [...players, live, delayed]
  const scores = new Map<number, string>()
  const positions = new Map<number, Map<number, Vec>>()
  const tape = new Map<number, string>()
  let failure: string | undefined
  let closing = false
  let dropped = false
  let start = 0
  let queuedAck = 0
  let resumeTick = -1
  let delayMs = 0
  const fail = (reason: string) => {
    failure ??= reason
  }

  function inspect(p: Stream, f: Frame) {
    const { tick, roster, units } = f
    check(f.mode === mode && f.time === tick / 20 && f.winner === null, 'Invalid match clock or mode')
    check(roster.length === count && new Set(roster.map((u) => u.id)).size === count, 'Bad roster')
    const bodies = new Map(units.map((u) => [u.id, u]))
    check(bodies.size === units.length, 'Duplicate unit')
    const visible = positions.get(tick) ?? new Map<number, Vec>()
    positions.set(tick, visible)
    for (const u of units) {
      check(u.x >= 0 && u.z >= 0 && Number.isFinite(u.x + u.z + u.hp), 'Invalid body ' + u.id)
    }
    for (const u of roster) {
      const rival = p.pick && u.team !== p.pick.team
      if (!p.pick || rival) {
        check(
          !u.build.length && !u.runes.length && !u.offer && !u.recap && u.rerolls === undefined,
          'Private loadout for ' + u.name,
        )
      }
      if (rival) {
        check(
          !u.gold && !u.xp && !u.spellCd && !u.healCd && u.cd.every((c) => c === 0),
          'Rival economy or cooldown for ' + u.name,
        )
      }
      if (bodies.has(u.id)) {
        check(bodies.get(u.id) === u && (!rival || tick > 0), 'Invalid visible row for ' + u.name)
        // Team and TV projections can each differ slightly from the host.
        const prior = visible.get(u.id)
        if (!prior) visible.set(u.id, { x: u.x, z: u.z })
        else
          check(
            Math.hypot(prior.x - u.x, prior.z - u.z) < 0.09,
            `${u.name} at ${u.x},${u.z} vs ${prior.x},${prior.z} on tick ${tick}`,
          )
      } else {
        check(
          rival && u.x === -1 && u.z === -1 && !u.moving && !u.target && !u.dir.x && !u.dir.z,
          'Missing ally or stale hidden row for ' + u.name,
        )
      }
      if (u.bot) {
        check(dropped && u.id === red.session?.id, 'Unexpected bot ' + u.name)
        p.sawBot = true
      }
    }
    const score = JSON.stringify([
      f.kills,
      roster.map((u) => [
        u.id,
        u.name,
        u.hero,
        u.team,
        u.level,
        u.score.earned,
        u.score.kills,
        u.score.deaths,
        u.score.assists,
        u.score.lastHits,
        u.items,
        u.hats,
        u.augments,
      ]),
    ])
    const previous = scores.get(tick)
    if (previous === undefined) scores.set(tick, score)
    else check(previous === score, `Scoreboard differs at ${tick}: ${previous} vs ${score}`)

    if (p.pick) {
      check(p.self?.name === p.name && p.self.team === p.pick.team && !p.self.bot, 'Wrong seat')
      if (tick === 0) {
        check(p.self.build.length, 'Missing private build')
        if (mode === 'aram') check(p.self.offer?.choices.length === 3, 'Missing opening hand')
      }
    } else {
      const t = p.timeline!
      check(
        t.gold.length && t.gold.every((g) => g.time <= f.time) && t.events.every((e) => e.time <= f.time),
        'Missing gold or future timeline',
      )
      const sample = JSON.stringify([roster.map((u) => [u.id, u.x, u.z, u.hp, u.bot]), t])
      if (p === live) tape.set(tick, sample)
      else {
        check(live.tick - tick >= 196, 'TV ran early at live tick ' + live.tick)
        if (tape.has(tick)) check(tape.get(tick) === sample, 'Delayed TV differs from live at ' + tick)
      }
    }
  }

  function receive(p: Stream, data: string | ArrayBuffer) {
    check(typeof data === 'string' || data instanceof ArrayBuffer, 'Expected arraybuffer WebSocket')
    const r = decodeReply(data)
    packet(data, r.type)
    if (r.type === 'pong') {
      check(p.pick && r.nonce === p.ping, 'Wrong pong nonce')
      p.pongs++
      return
    }
    if (r.type === 'frame' || r.type === 'delta') {
      check(p.pick && r.ack >= p.ack && r.ack <= p.sent, 'Unexpected player ack ' + r.ack)
      if (p === blue && r.type === 'delta' && r.delta.tick <= 2)
        check(r.ack === queuedAck + r.delta.tick - 1, 'Wrong queued cast ack ' + r.ack)
      p.ack = r.ack
      check(p.ack === p.sent || p.frame.tick - p.pendingAt < 10, 'Input stalled')
      if (r.type === 'frame') check(r.id === p.session?.id, 'Seat changed on baseline')
    } else if (r.type === 'broadcast' || r.type === 'broadcast-delta') {
      check(!p.pick && r.code === blue.room?.code, 'Wrong TV channel')
    } else return

    const tick = 'frame' in r ? r.frame.tick : r.delta.tick
    check(p.frame?.tick === tick, 'Replica missed wire tick ' + tick)
    if ('delta' in r) {
      check(r.delta.base === p.tick && tick === p.tick + (p.pick ? 1 : 2), 'Bad delta to ' + tick)
      p.deltas++
    } else {
      if (p.tick === -1) {
        check(tick === 0, 'Missing tick zero')
        if (p === delayed) delayMs = performance.now() - start
      } else if (p.pick) {
        check(p === red && dropped && p.baselines === 1 && tick > p.tick, 'Unexpected player rebase')
        resumeTick = tick
      } else {
        // Host catch-up can capture two even ticks before the next TV dispatch.
        check(tick > p.tick && tick % 2 === 0, 'Invalid TV rebase')
      }
      p.baselines++
    }
    const now = performance.now()
    if (p.last && r.type !== 'frame') p.maxGap = Math.max(p.maxGap, now - p.last)
    p.last = now
    p.tick = tick
    inspect(p, p.frame)
  }

  const Native = window.WebSocket
  window.WebSocket = class extends Native {
    stream?: Stream
    send(data: Parameters<WebSocket['send']>[0]) {
      if (!closing) {
        try {
          check(
            typeof data === 'string' || data instanceof Uint8Array || data instanceof ArrayBuffer,
            'Unsupported outbound data',
          )
          const c = decodeCommand(data)
          packet(data, c.type)
          check(c.v === VERSION, 'Wrong command version')
          if (!this.stream) {
            const p =
              c.type === 'create' || c.type === 'join'
                ? players.find((s) => s.name === c.pick.name)
                : c.type === 'resume'
                  ? red
                  : c.type === 'spectate'
                    ? c.delay
                      ? delayed
                      : live
                    : undefined
            check(p && !this.extensions && this.binaryType === 'arraybuffer', 'Bad socket for ' + c.type)
            this.stream = p
            p.socket = this
            this.addEventListener('message', (e) => {
              if (closing || failure) return
              try {
                receive(p, e.data)
              } catch (error) {
                fail(p.summary + ' ' + error)
              }
            })
          }
          const p = this.stream
          if (c.type === 'ping') p.ping = c.nonce
          if (c.type === 'input') {
            check(c.seq > p.sent, 'Sequence regressed')
            if (p.ack === p.sent) p.pendingAt = p.frame.tick
            p.sent = c.seq
          }
        } catch (error) {
          fail('Outgoing ' + error)
        }
      }
      super.send(data)
    }
  }

  let last = performance.now()
  async function until(label: string, done: () => boolean, timeout = 5000) {
    status.textContent = mode + ' / ' + label
    const end = performance.now() + timeout
    for (;;) {
      const now = performance.now()
      if (failure || now > end)
        throw Error(`${mode} / ${label}: ${failure ?? streams.map((p) => p.summary).join(', ')}`)
      for (const p of players) p.session?.advance((now - last) / 1000)
      last = now
      if (done()) return
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
  }

  try {
    for (const p of players) {
      p.client = new Client({
        waitForScene: true,
        status(state) {
          p.open = state === 'open'
          if (state === 'closed' || (state === 'retrying' && !(p === red && dropped && ++p.retries === 1)))
            fail(p.summary + ' ' + state)
        },
        error: (code) => fail(p.summary + ' ' + code),
        room: (room) => {
          p.room = room
        },
        play(session) {
          if (p.session) fail(p.name + ' got a replacement session')
          p.session = session
          p.frame = session.frame
          session.onSnapshot = (frame) => {
            p.frame = frame
          }
        },
      })
      p.client.connect(url)
    }
    await until('open sockets', () => players.every((p) => p.open))
    blue.client.create(mode, blue.pick!)
    await until('create', () => !!blue.room)
    const code = blue.room!.code
    for (const p of players.slice(1)) p.client.join(code, p.pick!)
    await until('full lobby', () => players.every((p) => p.room?.members.length === count))
    for (const p of [live, delayed]) {
      p.watch = new Watch(url, code, p === delayed ? 10 : 0, {
        status(state) {
          if (state === 'retrying') fail(p.summary + ' reconnect')
        },
        error: (code) => fail(p.summary + ' ' + code),
        watch(room) {
          if (room?.aram || room?.members.some((m) => m.build || m.runes)) fail(p.name + ' private room data')
          p.room = room
        },
        play(_, frame, timeline) {
          p.frame = frame
          p.timeline = timeline
        },
      })
    }
    await until('both TVs subscribed', () => !!live.room && !!delayed.room)
    for (let round = 0; round < (mode === 'aram' ? 2 : 1); round++) {
      for (const p of players.slice(1)) p.client.ready(true)
      await until('ready', () => blue.room!.members.slice(1).every((m) => m.ready))
      start = performance.now()
      blue.client.start()
      if (mode === 'aram' && !round) await until('ARAM deal', () => players.every((p) => !!p.room?.aram))
    }
    await until('first player and TV baselines', () => players.every((p) => p.session) && live.tick === 0)
    check(new Set(players.map((p) => p.session!.id)).size === count, 'Duplicate seats')
    const x = mode === 'classic' ? Math.SQRT1_2 : 1
    const z = mode === 'classic' ? -x : 0
    const stick = (p: Stream) => (p.pick!.team ? { x: -x, z: -z } : { x, z })
    for (const p of players) {
      p.session!.input({ action: { type: 'buy', item: 'knife' } })
      p.session!.input({ move: stick(p) })
    }
    // Queue two cast edges behind the tick-zero hold. The first acknowledgement
    // must stop before the second cast, even with shared team deltas.
    blue.session!.input({ action: { type: 'heal' } })
    queuedAck = blue.sent
    blue.session!.input({ action: { type: 'heal' } })
    for (const p of players) {
      check(p.session!.loaded, p.name + ' missing tick-zero handshake')
      void p.session!.loaded()
    }
    const settled = () => players.every((p) => p.ack === p.sent)
    await until('opening inputs', () => settled() && players.every((p) => p.self.items.includes('knife')))
    check(blue.self.healCd > 0, 'Heal had no cooldown')
    const before = red.sent
    red.session!.input({ move: stick(red) })
    const gate = openingGate(mode)
    await until('held movement past gate', () => players.every((p) => p.frame.time >= gate + 0.7), 10000)
    check(red.sent === before, 'Repeated held direction reached the wire')
    for (const p of players) {
      const base = p.session!.arena.bases[p.pick!.team]
      const distance = ((p.self.x - base.x) * x + (p.self.z - base.z) * z) * (p.pick!.team ? -1 : 1)
      check(distance > 3, p.summary + ' did not move toward mid')
      if (p !== blue && p !== red) p.session!.input({ move: { x: 0, z: 0 } })
    }

    const previous = red.socket
    dropped = true
    previous.close()
    await until(
      'bot takeover, resume and stick resend',
      () =>
        blue.sawBot &&
        red.socket !== previous &&
        resumeTick > 0 &&
        red.sent > before &&
        red.tick >= resumeTick + 4 &&
        red.self.moving &&
        settled(),
    )

    const { width, height } = blue.session!.arena
    const pair = [blue, red]
    const center = { x: width / 2, z: height / 2 }
    const sees = (p: Stream, other: Stream) => p.frame.units.some((u) => u.id === other.session!.id)
    const contact = () => sees(blue, red) && sees(red, blue)
    for (const p of pair) p.session!.input({ go: center })
    await until('mutual reveal at mid', contact, 18000)
    const reveal = blue.tick
    for (const p of pair) p.session!.input({ go: p.session!.arena.bases[p.pick!.team] })
    await until('return to fog', () => !sees(blue, red) && !sees(red, blue) && settled())
    const hidden = blue.tick
    await until('hidden ticks', () => blue.tick >= hidden + 5)
    for (const p of pair) p.session!.input({ go: center })
    await until('reveal after a visibility gap', contact)
    for (const p of pair) p.session!.input({ move: { x: 0, z: 0 } })
    await until(
      'delayed TV through resume and fresh player ticks',
      () =>
        delayed.tick >= resumeTick + 10 &&
        Math.abs(live.tick - delayed.tick - 200) <= 2 &&
        players.every((p) => p.tick >= hidden + 10) &&
        settled(),
      15000,
    )
    check(delayMs >= 9700 && delayMs <= 11500 && delayed.deltas >= 20, 'Bad TV delay ' + delayMs + 'ms')
    check(live.sawBot && delayed.sawBot, 'TV missed the temporary bot')
    check(
      pair.every((p) => !p.self.moving),
      'Stick release did not stop movement',
    )
    for (const p of streams) {
      check(p.deltas >= (p.tick / (p.pick ? 1 : 2)) * 0.9, p.summary + ' low delta cadence')
      check(p.maxGap < 1000 && performance.now() - p.last < 500, p.summary + ' stalled, gap ' + p.maxGap + 'ms')
      if (p.pick) check(p.pongs >= 2 && p.sent >= 3, p.summary + ' missing probes or inputs')
    }
    return {
      players: count,
      ticks: blue.tick,
      resumeTick,
      reveal,
      hidden,
      inputs: players.reduce((n, p) => n + p.sent, 0),
      live: live.tick,
      delayed: delayed.tick,
      delayMs: Math.round(delayMs),
      maxGapMs: Math.round(Math.max(...streams.map((p) => p.maxGap))),
    }
  } catch (error) {
    status.textContent += '\n' + streams.map((p) => p.summary).join('\n')
    throw error
  } finally {
    closing = true
    live.watch?.dispose()
    delayed.watch?.dispose()
    for (const p of players) p.client?.dispose()
    window.WebSocket = Native
  }
}

Object.assign(window, { binaryMatch })
