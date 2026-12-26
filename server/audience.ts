import type { Room } from '../src/net/api.ts'
import type { BroadcastReply, Command, Failure } from '../src/net/protocol.ts'
import type { Delay } from '../src/broadcast/types.ts'
import type { Frame } from '../src/sim/types.ts'
import type { Peer } from './rooms.ts'
import { Tape } from './tape.ts'

type Feed = { room: Room; sequence: number; revision: number; tape?: Tape }
type Viewer = {
  pin?: string
  delay: Delay
  feed?: Feed
  revision: number
  tick: number
  finalAt?: number
  after: number
}
const send = (peer: Peer, msg: BroadcastReply) => peer.send(JSON.stringify(msg))

// View-only membership is completely independent from the seat and token maps.
// A socket gets exactly one role. Re-subscribing always requests a new baseline.
export class Audience {
  private viewers = new Map<Peer, Viewer>()
  private feeds = new Map<string, Feed>()
  private sequence = 0
  has(peer: Peer) {
    return this.viewers.has(peer)
  }
  leave(peer: Peer) {
    this.viewers.delete(peer)
  }
  watching(code: string) {
    for (const v of this.viewers.values()) if (v.feed?.room.code === code) return true
    return false
  }
  publish(room: Room) {
    const old = this.feeds.get(room.code)
    // Once play starts the only source of updates, including the result, is the tape.
    if (old?.tape || room.phase === 'finished') return
    const start = room.phase === 'match'
    const next: Feed = {
      room: {
        ...room,
        members: room.members.map((m) => ({
          key: m.key,
          hero: m.hero,
          team: m.team,
          lane: m.lane,
          spell: m.spell,
          name: m.name,
          connected: m.connected,
          ready: m.ready,
          skin: m.skin,
          accessory: m.accessory,
        })),
      },
      revision: (old?.revision ?? 0) + 1,
      sequence: !old || start ? ++this.sequence : old.sequence,
      tape: start ? new Tape() : undefined,
    }
    this.feeds.set(room.code, next)
  }
  capture(code: string, frame: Frame, now: number) {
    this.feeds.get(code)?.tape?.capture(frame, now)
  }
  remove(code: string) {
    this.feeds.delete(code)
    for (const [peer, viewer] of this.viewers) {
      if (viewer.pin === code) {
        this.viewers.delete(peer)
        if (viewer.finalAt === undefined) peer.send('{"type":"error","code":"expired"}')
      } else if (viewer.feed?.room.code === code) viewer.feed = undefined
    }
  }
  watch(peer: Peer, cmd: Extract<Command, { type: 'spectate' }>, now: number): Failure | undefined {
    if (cmd.code && !this.feeds.has(cmd.code)) return 'not-found'
    const viewer: Viewer = { pin: cmd.code, delay: cmd.delay ?? 10, revision: -1, tick: -1, after: 0 }
    this.viewers.set(peer, viewer)
    this.dispatch(peer, viewer, now)
  }
  private choose(v: Viewer, now: number) {
    if (v.pin) return this.feeds.get(v.pin)
    if (v.feed?.tape && (v.finalAt === undefined || now - v.finalAt < 5000)) return v.feed
    let match: Feed | undefined, lobby: Feed | undefined
    for (const item of this.feeds.values()) {
      if (item.sequence <= v.after) continue
      if (item.tape) {
        const ended = item.tape.endedAt
        if (ended !== undefined && now - ended >= v.delay * 1000) continue
        if (!match || item.sequence > match.sequence) match = item
      } else if (!lobby || item.sequence > lobby.sequence) lobby = item
    }
    return match ?? lobby
  }
  private dispatch(peer: Peer, v: Viewer, now: number) {
    if (peer.buffered() > 128 * 1024) return
    const feed = this.choose(v, now)
    if (!feed && v.finalAt !== undefined) return // keep the report until the next match
    if (feed !== v.feed || v.revision !== (feed?.revision ?? 0)) {
      v.feed = feed
      v.revision = feed?.revision ?? 0
      v.tick = -1
      v.finalAt = undefined
      send(peer, { type: 'watch', auto: !v.pin, delay: v.delay, room: feed?.room })
    }
    if (!feed?.tape || v.finalAt !== undefined) return
    const entry = feed.tape.at(v.delay, now)
    if (!entry || v.tick === entry.frame.tick) return
    peer.send(feed.tape.packet(feed.room.code, entry, v.tick))
    v.tick = entry.frame.tick
    if (entry.frame.winner !== null) {
      v.finalAt = now
      v.after = feed.sequence
    }
  }
  update(now: number) {
    for (const feed of this.feeds.values()) feed.tape?.trim(now)
    for (const [peer, viewer] of this.viewers) this.dispatch(peer, viewer, now)
  }
}
