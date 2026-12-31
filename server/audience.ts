import { randomBytes } from 'node:crypto'
import type { Room } from '../src/net/api.ts'
import type { BroadcastReply, Command, Failure } from '../src/net/protocol.ts'
import type { Delay, Timeline } from '../src/broadcast/types.ts'
import type { Frame } from '../src/sim/types.ts'
import { copyLook } from '../src/sim/looks.ts'
import type { Peer } from './rooms.ts'
import { Tape } from './tape.ts'

export interface BoothListener {
  preview(frame: Frame, add: Timeline): void
  release(tick: number): void
  detach(): void
}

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
  booth?: { key: string; seen: number; listener?: BoothListener }
}
const reportMs = 5000
const send = (peer: Peer, msg: BroadcastReply) => peer.send(JSON.stringify(msg))

function detach(v: Viewer) {
  const listener = v.booth?.listener
  v.booth = undefined
  try {
    listener?.detach()
  } catch {
    // A failed speech transport must not stop the room clock.
  }
}

// View-only membership is completely independent from the seat and token maps.
// A socket gets exactly one role. Re-subscribing always requests a new baseline.
export class Audience {
  private viewers = new Map<Peer, Viewer>()
  private feeds = new Map<string, Feed>()
  private sequence = 0
  private updated = -Infinity
  has(peer: Peer) {
    return this.viewers.has(peer)
  }
  leave(peer: Peer) {
    const viewer = this.viewers.get(peer)
    this.viewers.delete(peer)
    if (viewer) detach(viewer)
  }
  followBooth(key: string, ip: string, listener: BoothListener): (() => void) | undefined {
    for (const [peer, v] of this.viewers) {
      if (!ip || ip !== peer.ip || !v.booth || v.booth.key !== key || v.finalAt !== undefined) continue
      // A new speech connection can arrive before the old socket closes.
      // Retain the preview cursor across handovers to avoid buying a line twice.
      const booth = { key, seen: v.booth.seen, listener }
      detach(v)
      v.booth = booth
      return () => {
        if (v.booth === booth) v.booth = { key, seen: booth.seen }
      }
    }
  }
  watching(code: string) {
    for (const v of this.viewers.values()) if (!v.expired && v.feed?.room.code === code) return true
    return false
  }
  // A rematch can replace the room feed before an existing viewer has
  // received the old final packet and held its report for five seconds.
  hasTail(code: string) {
    for (const v of this.viewers.values()) {
      if (v.feed?.room.code !== code || v.feed.tape?.endedAt === undefined) continue
      if (v.finalAt === undefined || this.updated < v.finalAt + reportMs) return true
    }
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
  nextFrame(code: string, now: number) {
    return this.feeds.get(code)?.tape?.next(10, now, true) ?? Infinity
  }
  remove(code: string) {
    this.feeds.delete(code)
    for (const [peer, viewer] of this.viewers) {
      if (viewer.feed?.room.code === code) detach(viewer)
      // Players may all leave the new lobby before the old ending airs.
      if (viewer.feed?.room.code === code && viewer.feed.tape?.endedAt !== undefined) {
        viewer.expired = true
        continue
      }
      if (viewer.pin === code) {
        this.leave(peer)
        if (viewer.finalAt === undefined) peer.send('{"type":"error","code":"expired"}')
      } else if (viewer.feed?.room.code === code) viewer.feed = undefined
    }
  }
  watch(peer: Peer, cmd: Extract<Command, { type: 'spectate' }>, now: number): Failure | undefined {
    if (cmd.code && !this.feeds.has(cmd.code)) return 'not-found'
    this.leave(peer)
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
    if (v.booth && v.finalAt !== undefined && now >= v.finalAt + reportMs) detach(v)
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
      detach(v)
      v.feed = feed
      v.revision = feed?.revision ?? 0
      v.tick = -1
      v.finalAt = undefined
      if (feed?.tape && v.delay === 10 && peer.ip)
        v.booth = { key: randomBytes(24).toString('base64url'), seen: -1 }
      send(peer, { type: 'watch', auto: !v.pin, delay: v.delay, room: feed?.room, booth: v.booth?.key })
    }
    if (!feed?.tape || v.finalAt !== undefined) return
    const entry = feed.tape.at(v.delay, now)
    if (entry && v.tick !== entry.frame.tick) {
      peer.send(feed.tape.packet(feed.room.code, entry, v.tick))
      v.tick = entry.frame.tick
      if (entry.frame.winner !== null) {
        v.finalAt = now
        v.lobbyAfter = Math.max(v.lobbyAfter, feed.sequence)
      }
      try {
        v.booth?.listener?.release(v.tick)
      } catch {
        detach(v)
      }
    }
    // The two gates can change independently on an odd tick. Advance even
    // without a listener so a late opt-in never prepares a backlog.
    const booth = v.booth
    if (!booth || v.finalAt !== undefined) return
    const ahead = feed.tape.ahead(now)
    if (!ahead || ahead.frame.tick <= booth.seen) return
    booth.seen = ahead.frame.tick
    if (booth.seen > v.tick && ahead.add.events.length) {
      try {
        booth.listener?.preview(ahead.frame, ahead.add)
      } catch {
        detach(v)
      }
    }
  }
  update(now: number) {
    this.updated = now
    for (const feed of this.feeds.values()) feed.tape?.trim(now)
    for (const [peer, viewer] of this.viewers) {
      viewer.feed?.tape?.trim(now)
      this.dispatch(peer, viewer, now)
    }
  }
  // Rooms schedules its current tape. A replacement lobby has no simulation
  // clock, and a blocked viewer's report starts only when its final is sent.
  next(now: number) {
    let next = Infinity
    for (const { feed, finalAt, delay, booth } of this.viewers.values()) {
      if (!feed?.tape || (finalAt === undefined && this.feeds.get(feed.room.code) === feed)) continue
      const at = finalAt === undefined ? feed.tape.next(delay, now, !!booth) : finalAt + reportMs
      // A blocked peer is retried by the socket's drain handler.
      if (at > now) next = Math.min(next, at)
    }
    return next
  }
}
