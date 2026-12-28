import type { Room } from '../src/net/api.ts'
import type { BroadcastReply, Command, Failure } from '../src/net/protocol.ts'
import type { Delay } from '../src/broadcast/types.ts'
import type { Frame } from '../src/sim/types.ts'
import { copyLook } from '../src/sim/looks.ts'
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
  expired?: boolean
  lobbyAfter: number
}
const reportMs = 5000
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
    for (const v of this.viewers.values()) if (!v.expired && v.feed?.room.code === code) return true
    return false
  }
  publish(room: Room) {
    const old = this.feeds.get(room.code)
    // Only replace a match after its terminal capture. Existing viewers keep
    // their own reference to that tape, never a chain of previous rounds.
    const rematch = old && (room.round ?? 1) > (old.room.round ?? 1)
    if (room.phase === 'finished' || (old?.tape && (!rematch || old.tape.endedAt === undefined))) return
    const start = room.phase === 'match'
    const next: Feed = {
      room: {
        ...room,
        banned: [...room.banned],
        members: room.members.map((m) => ({
          key: m.key,
          hero: m.hero,
          concealed: m.concealed,
          team: m.team,
          lane: m.lane,
          spell: m.spell,
          name: m.name,
          connected: m.connected,
          ready: m.ready,
          pending: m.pending,
          ...(!m.concealed && copyLook(m)),
        })),
      },
      revision: (old?.revision ?? 0) + 1,
      sequence: !old || rematch || start ? ++this.sequence : old.sequence,
      tape: start ? new Tape() : undefined,
    }
    this.feeds.set(room.code, next)
  }
  capture(code: string, frame: Frame, now: number) {
    this.feeds.get(code)?.tape?.capture(frame, now)
  }
  finalTimeline(code: string) {
    return this.feeds.get(code)?.tape?.finalTimeline
  }
  remove(code: string) {
    this.feeds.delete(code)
    for (const [peer, viewer] of this.viewers) {
      // Players may all leave the new lobby before the old ending airs.
      if (viewer.feed?.room.code === code && viewer.feed.tape?.endedAt !== undefined) {
        viewer.expired = true
        continue
      }
      if (viewer.pin === code) {
        this.viewers.delete(peer)
        if (viewer.finalAt === undefined) peer.send('{"type":"error","code":"expired"}')
      } else if (viewer.feed?.room.code === code) viewer.feed = undefined
    }
  }
  watch(peer: Peer, cmd: Extract<Command, { type: 'spectate' }>, now: number): Failure | undefined {
    if (cmd.code && !this.feeds.has(cmd.code)) return 'not-found'
    const viewer: Viewer = { pin: cmd.code, delay: cmd.delay ?? 0, revision: -1, tick: -1, lobbyAfter: 0 }
    this.viewers.set(peer, viewer)
    this.dispatch(peer, viewer, now)
  }
  private choose(v: Viewer, now: number) {
    if (v.feed?.tape) {
      if (v.finalAt === undefined || now < v.finalAt + reportMs) return v.feed
      const rematch = this.feeds.get(v.feed.room.code)
      if (rematch?.tape && rematch !== v.feed) return rematch
    }
    if (v.pin) return this.feeds.get(v.pin)
    let match: Feed | undefined, lobby: Feed | undefined
    for (const item of this.feeds.values()) {
      if (item.tape) {
        // A later start can finish first. Each tape's own delayed ending
        // determines eligibility, regardless of room code or start order.
        const ended = item.tape.endedAt
        if (ended !== undefined && now >= ended + v.delay * 1000) continue
        if (!match || item.sequence > match.sequence) match = item
      } else if (item.sequence > v.lobbyAfter && (!lobby || item.sequence > lobby.sequence)) lobby = item
    }
    return match ?? lobby
  }
  private dispatch(peer: Peer, v: Viewer, now: number) {
    if (v.expired && v.finalAt !== undefined && now >= v.finalAt + reportMs) {
      v.feed = undefined
      v.expired = false
      if (v.pin) {
        this.leave(peer)
        return
      }
    }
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
      v.lobbyAfter = Math.max(v.lobbyAfter, feed.sequence)
    }
  }
  update(now: number) {
    for (const feed of this.feeds.values()) feed.tape?.trim(now)
    for (const [peer, viewer] of this.viewers) {
      viewer.feed?.tape?.trim(now)
      this.dispatch(peer, viewer, now)
    }
  }
  // Rooms schedules the current round. A replacement lobby may have no
  // simulation clock at all, so wake separately for its viewers' old tapes.
  next(now: number) {
    let next = Infinity
    for (const { feed, finalAt, delay } of this.viewers.values()) {
      if (!feed?.tape || this.feeds.get(feed.room.code) === feed) continue
      const at = finalAt === undefined ? feed.tape.next(delay, now) : finalAt + reportMs
      // A blocked peer is retried by the socket's drain handler.
      if (at > now) next = Math.min(next, at)
    }
    return next
  }
}
