import type { MasteryLevel } from '../src/career.ts'
import { randomBytes, randomInt, randomUUID } from 'node:crypto'
import { generateRoomCode } from './room-code.ts'
import type { Completion, FoundMatch } from './matched.ts'
import { isQueueCommand, type QueueMode } from '../src/net/queue-types.ts'
import { PartyDraft } from './draft.ts'
import type { PartyRules, Room } from '../src/net/api.ts'
import { encodeReply as encode, type Command, type Failure } from '../src/net/protocol.ts'
import { validCode } from '../src/net/wire.ts'
import { deltaBody, withAck } from '../src/net/binary.ts'
import { SampleWindow } from '../src/net/samples.ts'
import { aramRoster, changeAram, dealAram, type AramDeck } from '../src/sim/aram.ts'
import { SignalBudget, signalFits } from '../src/sim/signals.ts'
import { isSocial, STICKER_COOLDOWN } from '../src/sim/stickers.ts'
import { HERO_IDS, LANES, LOOK_SLOTS } from '../src/sim/types.ts'
import type { Action, Frame, HeroId, Input, Lane, Mode, Options, PickConfig, Team, Unit } from '../src/sim/types.ts'
import { Snapshots } from './snapshots.ts'
import { Audience, type BoothListener } from './audience.ts'
import { TeamVote } from './team-vote.ts'
import { Honors } from './honors.ts'
import { isAccountId } from '../src/broadcast/history.ts'
import type { Channel, Timeline } from '../src/broadcast/types.ts'

export interface Engine {
  world: Frame
  readonly orders?: { queued(u: Unit): Action | undefined }
  players: number[]
  view(team: Team): Frame
  input(id: number, cmd: Input): void
  setBoost?(id: number, enabled: boolean): void
  setBot(id: number, enabled: boolean): void
  step(surrender?: Team): void
}
export type Factory = (options: Options) => Engine

export interface Peer {
  readonly ip?: string
  readonly accountId?: string
  readonly handle?: string
  send(data: string | Uint8Array): void
  buffered(): number
  close(): void
}
type Seat = {
  pick: PickConfig
  invitation?: { key: symbol; generation?: string; owner?: string }
  accountId?: string
  regroup?: true
  rating?: { stars: number; mmr: number }
  inactiveSince?: number
  idle?: boolean
  afk?: boolean
  key: string
  token: string
  peer?: Peer
  ready: boolean
  warmup?: true
  // A reconnect may have missed the old final packet while someone else
  // returned to the lobby. Retain that seat's private terminal view only.
  pending?: Uint8Array
  until: number
  id: number
  tick: number
  ack: number
  signalBudget: SignalBudget
  stickerReadyAt: number
  queue: Array<{ seq: number; input: Input; interrupt?: Input }>
}
type ReadTier = (accountId: string, hero: HeroId) => MasteryLevel
type Table = {
  readTier?: ReadTier
  code: string
  resultKey?: string
  readonly creatorIp?: string
  mode: Mode
  match?: Pick<FoundMatch, 'mode' | 'matchId'> & { aramUntil?: number }
  seats: Seat[]
  host: string
  banned: HeroId[]
  round: number
  rules: PartyRules
  nudgeAt?: number
  votes?: [TeamVote, TeamVote]
  surrendered?: Team
  honors?: Honors
  draft?: PartyDraft
  aram?: [AramDeck, AramDeck]
  loadingUntil?: number
  preparing?: Set<Seat>
  finishedAt?: number
  expires: number
  viewerUntil?: number
  game?: Engine
  next: number
  tailUntil?: number
  history: [Snapshots, Snapshots]
  audience: Audience
}

// Private storage only. The socket ID is supplied by the transport. Resume
// tokens and unrevealed hands must never enter directory or presence records.
type LobbySeat = Pick<Seat, 'pick' | 'key' | 'token' | 'ready' | 'warmup' | 'until'> & {
  peer?: string
  accountId?: string
  invite?: string
}
export type RoomLobbyState = Pick<
  Table,
  'code' | 'creatorIp' | 'mode' | 'host' | 'banned' | 'round' | 'rules' | 'nudgeAt' | 'aram' | 'expires'
> & {
  version: 1
  seats: LobbySeat[]
}

type RoomSummary = {
  channel: Channel
  expires: number
  queue?: QueueMode
  matchId?: string
  active: boolean
  accounts: string[]
  members: Array<{ id: string; key: string; invite?: string }>
  hibernatable: boolean
}

const phase = (t: Table): Room['phase'] =>
  !t.game ? 'lobby' : t.game.world.winner === null ? 'match' : 'finished'
const lanes = (mode: Mode): readonly Lane[] => (mode === 'duel' ? ['mid'] : LANES)
const locked = (t: Table) => !!(t.aram || t.draft || t.seats.length >= lanes(t.mode).length * 2)
const id = (bytes: number) => randomBytes(bytes).toString('base64url')
const lobbyLifetime = 30 * 60_000
const lobbyGrace = 20_000
const stepMs = 50
const afkMs = 60_000
const aramDraftMs = 20_000

function channel(t: Table): Channel {
  return {
    code: t.code,
    mode: t.mode,
    phase: phase(t),
    players: t.seats.filter((s) => s.peer).length,
    ...(locked(t) ? { locked: true } : {}),
  }
}

function openInvitation(t: Table, s: Seat): Seat['invitation'] {
  if (!s.peer || s.pending || t.match || t.game || locked(t)) return
  return (s.invitation ??= { key: Symbol() })
}

// Keep the in-process symbol for LivePresence. Allocate its serializable
// counterpart only for runtimes that export membership across instances.
function inviteGeneration(t: Table, s: Seat, owner: string | undefined) {
  // A session may be revoked while its transport is still connected.
  if (s.invitation?.generation && s.invitation.owner !== owner) s.invitation = undefined
  if (!owner) return
  const invite = openInvitation(t, s)
  if (!invite) return
  invite.owner = owner
  return (invite.generation ??= randomUUID())
}

function active(t: Table) {
  return !!t.draft || phase(t) === 'match' || (!!t.match && !t.game) ||
    t.tailUntil !== undefined || t.audience.hasTail(t.code)
}

function hibernatable(t: Table, running = active(t)) {
  return !t.game && !running && !t.seats.some((s) => s.pending)
}

function newSeat(pick: PickConfig, key = id(9), token = id(24)): Seat {
  return {
    key,
    token,
    ready: false,
    until: 0,
    id: 0,
    tick: -1,
    ack: 0,
    signalBudget: new SignalBudget(),
    stickerReadyAt: 0,
    queue: [],
    pick,
  }
}

function inactive(s: Seat, now: number) {
  return s.inactiveSince !== undefined && now - s.inactiveSince > afkMs
}

function actionGroup(action: Action) {
  switch (action.type) {
    case 'attack':
    case 'last':
    case 'push':
      return 'basic'
    case 'augment':
    case 'reroll':
    case 'buy':
    case 'sell':
    case 'swap':
      return 'shop'
    case 'lock':
    case 'stop':
      return 'control'
    default:
      return 'cast'
  }
}

// A reassigned hero waits for its own saved outfit from the client.
function assignHero(pick: PickConfig, hero: HeroId) {
  if (pick.hero === hero) return
  pick.hero = hero
  for (const slot of LOOK_SLOTS) delete pick[slot]
}

function free(t: Table, p: PickConfig): PickConfig {
  const hero =
    t.mode === 'aram'
      ? p.hero
      : [p.hero, ...HERO_IDS].find(
          (h) => !t.banned.includes(h) && !t.seats.some((s) => s.pick.hero === h),
        )!
  const choices = lanes(t.mode)
  for (const team of [p.team, (1 - p.team) as Team]) {
    for (const lane of [p.lane, ...choices]) {
      if (choices.includes(lane) && !t.seats.some((s) => s.pick.team === team && s.pick.lane === lane)) {
        const pick = { ...p, team, lane }
        assignHero(pick, hero)
        return pick
      }
    }
  }
  throw new Error('Room capacity invariant')
}

function clearReady(t: Table) {
  for (const seat of t.seats) seat.ready = false
}

function shuffle<T>(values: T[]) {
  for (let i = values.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    const value = values[i]
    values[i] = values[j]
    values[j] = value
  }
  return values
}

// Leave absent seats in place. The extra player on an odd roster and
// the lanes on each side are drawn independently of join order.
function shuffleTeams(t: Table): Failure | undefined {
  if (t.draft || t.aram) return 'started'
  if (t.seats.some(s => s.pending)) return 'not-ready'
  const players = shuffle(t.seats.filter(s => s.peer))
  if (players.length < 2) return 'not-ready'
  const open = ([0, 1] as const).map(team => shuffle(lanes(t.mode).filter(lane =>
    !t.seats.some(s => !s.peer && s.pick.team === team && s.pick.lane === lane))))
  let team = randomInt(2) as Team
  for (const seat of players) {
    if (!open[team].length) team = team === 0 ? 1 : 0
    seat.pick.team = team
    seat.pick.lane = open[team].pop()!
    team = team === 0 ? 1 : 0
  }
  clearReady(t)
}

function teamChanged(t: Table, team: Team) {
  const vote = t.votes?.[team]
  if (!vote || t.surrendered !== undefined) return
  vote.refresh(t.game!.world.time)
  if (vote.passed) t.surrendered = team
}

function assignAram(seat: Seat, hero: HeroId) {
  assignHero(seat.pick, hero)
  delete seat.pick.build
  delete seat.pick.runes
  seat.ready = false
}

function startAramDraft(t: Table) {
  const random = () => randomInt(2 ** 32) / 2 ** 32
  t.aram = [dealAram(random), dealAram(random)]
  // Slots stay fixed even if a disconnected seat expires and becomes a bot.
  for (const seat of t.seats) {
    const { team, lane } = seat.pick
    assignAram(seat, t.aram[team].hands[LANES.indexOf(lane)])
  }
}

function stopDraft(t: Table) {
  t.draft = undefined
  t.banned = []
  clearReady(t)
}

// Reserve every human seat before changing anything. ARAM permits duplicate
// heroes and two Classic teammates might need opposite sides for a Duel.
function changeBattlefield(t: Table, mode: Mode): Failure | undefined {
  if (t.aram || t.draft) return 'started'
  if (t.mode === mode) return
  if (t.seats.length > lanes(mode).length * 2) return 'full'
  if (t.seats.some((seat) => seat.pending || !seat.peer)) return 'not-ready'
  const next = { ...t, mode, seats: [] as Seat[], banned: [] }
  for (const seat of t.seats) {
    const pick = free(next, seat.pick)
    // Clients refresh mode-specific equipment from their own profiles.
    delete pick.build
    delete pick.runes
    next.seats.push({ ...seat, pick })
  }
  t.mode = mode
  t.seats.forEach((seat, i) => {
    seat.pick = next.seats[i].pick
    seat.invitation = undefined
  })
  t.rules.draft = false
  stopDraft(t)
}

function renameSeat(t: Table, seat: Seat, name: string) {
  seat.pick.name = name
  t.draft?.rename(seat.key, name)
  if (!t.game || !seat.id) return
  for (const unit of t.game.world.units) {
    if (unit.id === seat.id || (unit.kind === 'clone' && unit.owner === seat.id)) unit.name = name
  }
}

function syncDraft(t: Table) {
  const draft = t.draft!
  t.banned = draft.banned
  if (!draft.locked) return
  const players = draft.roster()
  t.seats.forEach((seat, index) => (seat.pick = players[index]))
}

function returnToLobby(t: Table, returning: Seat, now: number) {
  if (t.game) {
    t.seats = t.seats.filter((s) => s.peer || (s.token && s.until > now))
    for (const seat of t.seats) {
      // Keep the old team view even if the host swaps sides before the
      // other phone reconnects. New round traffic starts at sequence one.
      if (seat !== returning) {
        const frame = t.history[seat.pick.team].current!
        seat.pending = encode({ type: 'frame', id: seat.id, ack: seat.ack, frame })
      }
      seat.id = seat.ack = 0
      seat.accountId = undefined
      seat.tick = -1
      seat.warmup = undefined
      seat.queue.length = 0
      seat.signalBudget = new SignalBudget()
      seat.stickerReadyAt = 0
    }
    t.round++
    t.nudgeAt = undefined
    t.votes = undefined
    t.surrendered = undefined
    t.game = undefined
    t.resultKey = undefined
    t.loadingUntil = undefined
    t.preparing = undefined
    t.history = [new Snapshots(), new Snapshots()]
    t.next = 0
    t.finishedAt = t.viewerUntil = t.tailUntil = undefined
    stopDraft(t)
  }
  returning.pending = undefined
  if (!t.seats.some(s => s.pending)) t.honors = undefined
  t.expires = now + lobbyLifetime
  announce(t, now)
}

function announce(t: Table, now: number, recipient?: Seat | 'all' | 'audience') {
  // Closing and reopening between social polls must not revive old invites.
  if (t.game || locked(t)) for (const s of t.seats) s.invitation = undefined
  if (!t.seats.some((s) => s.key === t.host && s.peer))
    t.host = (t.seats.find((s) => s.peer) ?? t.seats[0]).key
  // Derive only the chosen hero's tier. In the draft the public pick
  // can differ from the seat owner's private, pre-draft preference.
  const tier = (s: Seat, hero: HeroId) => {
    const owner = t.match || t.game ? s.accountId : s.peer?.accountId
    return owner ? t.readTier?.(owner, hero) : undefined
  }
  const draft = t.game ? undefined : t.draft?.view(now)
  for (const slot of draft?.slots ?? []) {
    if (!slot.key || !slot.hero) continue
    const seat = t.seats.find((s) => s.key === slot.key)
    if (seat) slot.mastery = tier(seat, slot.hero)
  }
  const room: Room = {
    code: t.code,
    mode: t.mode,
    host: t.host,
    ...(t.match && { queue: t.match.mode, matchId: t.match.matchId }),
    ...(t.match?.aramUntil !== undefined && {
      draftRemainingMs: Math.min(aramDraftMs, Math.max(0, Math.ceil(t.match.aramUntil - now))),
    }),
    round: t.round,
    rules: t.rules,
    draft,
    phase: phase(t),
    banned: t.banned,
    members: t.seats.map((s) => ({
      ...s.pick,
      mastery: tier(s, s.pick.hero),
      key: s.key,
      ready: s.ready,
      pending: !!s.pending || undefined,
      connected: !!s.peer,
    })),
  }
  // Keep ranked intent and ARAM hands on their own team. Revealing even the
  // latest roll would let an observer reconstruct the bench by diff.
  const concealed = room.phase === 'lobby' && (room.mode === 'aram' || t.match?.mode === 'ranked')
  const publicSeats = concealed
    ? room.members.map(({ key, team, lane, name, ready, pending, connected }) => ({
        key, team, lane, name, ready, pending, connected,
        concealed: true, hero: 'frog' as const, spell: 'flash' as const,
      }))
    : room.members
  t.audience.publish({ ...room, members: publicSeats })
  if (recipient === 'audience') return
  for (const s of t.seats) {
    if (!s.peer) continue
    // The owner may inspect their saved build. Opponents and the audience
    // should see only public picks, including during a reconnect.
    const members = room.members.map((m, i) => {
      if (m.key === s.key) return m
      if (concealed && m.team !== s.pick.team) return publicSeats[i]
      return { ...m, build: undefined, runes: undefined }
    })
    const deck = t.aram?.[s.pick.team]
    const aram = deck && {
      hands: deck.hands,
      bench: deck.bench,
      dice: deck.dice[LANES.indexOf(s.pick.lane)],
    }
    s.peer.send(
      encode({
        type: 'room',
        room: {
          ...room, members, aram,
          regroup: s.regroup,
          resultKey: s.accountId && s.peer.accountId === s.accountId ? t.resultKey : undefined,
        },
        warmup: room.phase === 'lobby' || t.preparing?.has(s) ? true : undefined,
        key: s.key,
        token: recipient === 'all' || s === recipient ? s.token : undefined,
      }),
    )
  }
}

class RoomMetrics {
  readonly tickLateMs = new SampleWindow()
  readonly snapshotMs = new SampleWindow()
  readonly backlogBytes = new SampleWindow()
  broadcasts = 0
  skippedFrames = 0
  skippedTicks = 0

  canSend(bytes: number, sampled: boolean) {
    const ready = bytes < 64 * 1024
    if (sampled || !ready) this.backlogBytes.add(bytes)
    if (!ready) this.skippedFrames++
    return ready
  }
}

// Encode once per team. A slow reader skips updates, then automatically
// receives a full frame when its baseline is out of date. Reliable WebSocket
// ordering keeps the common path free of client acknowledgements.
function broadcast(t: Table, now: number, metrics: RoomMetrics, final = false) {
  // Sample the first fanout, then rotate across even/odd ticks and up to eight active rooms.
  const sampled = metrics.broadcasts++ % 11 === 0
  const started = sampled ? performance.now() : 0
  const game = t.game!
  t.audience.capture(t.code, game.world, now)
  for (const team of [0, 1] as const) {
    const seats = t.seats.filter(
      (s) => s.pick.team === team && s.peer && (final || metrics.canSend(s.peer.buffered(), sampled)),
    )
    // A disconnected team still needs the final view if a phone resumes
    // after another player has already reopened this room.
    if (!seats.length && !final) continue
    const delta = t.history[team].update(game.view(team))
    const frame = t.history[team].current!
    let message: Uint8Array | undefined
    for (const s of seats) {
      if (s.tick !== -1 && s.tick === delta.base && frame.tick === s.tick + 1) {
        // Share the large payload, with only the consumed input sequence per seat.
        message ??= deltaBody(delta)
        s.peer!.send(withAck(message, s.ack))
      } else {
        s.peer!.send(encode({ type: 'frame', frame, id: s.id, ack: s.ack }))
      }
      s.tick = frame.tick
    }
  }
  if (sampled) metrics.snapshotMs.add(performance.now() - started)
}

type Completed = (
  frame: Frame,
  timeline: Timeline,
  seats: ReadonlySet<number>,
  accounts: ReadonlyMap<number, string> | undefined,
  details: Completion,
) => void

// Keep the first snapshot available while the players compile their own scenes.
// Each seat releases once. Spectators and replacement sockets never add time.
function loaded(t: Table, s: Seat, now: number) {
  if (!t.preparing?.delete(s) || t.preparing.size) return
  t.preparing = undefined
  t.next = Math.min(t.next, now + stepMs)
}

function advance(t: Table, now: number, metrics: RoomMetrics, completed?: Completed) {
  const game = t.game!
  t.preparing = undefined
  if (t.match) {
    for (const s of t.seats) {
      if (!s.peer || s.idle) continue
      // Waiting for the first paint or a draft turn is not idle play.
      s.inactiveSince ??= t.next - stepMs
      if (!inactive(s, now)) continue
      s.afk = s.idle = true
      game.setBot(s.id, true)
      teamChanged(t, s.pick.team)
    }
  }
  // Limit catch-up after scheduling stalls. Never let a busy room monopolize
  // the event loop, and never enlarge a physics step.
  for (let n = 0; n < 4 && now >= t.next; n++) {
    metrics.tickLateMs.add(now - t.next)
    t.next += stepMs
    const views: Partial<Record<Team, Frame>> = {}
    for (const s of t.seats) {
      if (!s.peer) continue
      // Serialize casts that actually fired, keeping recall and acknowledgements
      // ordered. A blocked cast consumes no slot: a later tap in this same
      // packet burst must replace it before this tick can release the buffer.
      let cast: Action['type'] | undefined
      while (s.queue.length) {
        const action = s.queue[0].input.action
        const group = action && actionGroup(action)
        if (cast && group === 'cast') {
          const u = game.world.roster.find(unit => unit.id === s.id)
          if (!u || cast === 'recall' || action?.type === 'recall' || !game.orders?.queued(u)) break
        }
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
        if (cmd.action || cmd.move || cmd.go || isSocial(cmd)) game.input(s.id, cmd)
        s.ack = seq
      }
    }
    game.step(t.surrendered)
    if (t.votes && game.world.winner === null) {
      t.votes[0].tick(game.world.time)
      t.votes[1].tick(game.world.time)
    }
    if (game.world.winner !== null) {
      t.finishedAt = now
      t.expires = now + (t.seats.some((s) => s.peer) ? 5 * 60_000 : 60_000)
      if (!t.match) t.tailUntil = now + 10_000
      // Continue the regular even-tick cadence. The tape also schedules
      // exact deadlines for highlights and their private previews.
      t.next = now + (game.world.tick % 2 ? stepMs : 2 * stepMs)
      announce(t, now)
      t.honors = new Honors(t.round, t.seats)
      for (const s of t.seats) t.honors.send(s)
      broadcast(t, now, metrics, true)
      const timeline = t.audience.finalTimeline(t.code)
      if (t.match) t.audience.remove(t.code)
      if (timeline && completed) {
        try {
          const accounts = new Map<number, string>()
          const afk = new Set<number>()
          const ratings = new Map<number, { stars: number; mmr: number }>()
          for (const s of t.seats) {
            if (s.accountId) accounts.set(s.id, s.accountId)
            if (s.rating) ratings.set(s.id, s.rating)
            if (s.afk || inactive(s, now)) afk.add(s.id)
          }
          completed(game.world, timeline, new Set(t.seats.map((s) => s.id)), accounts, {
            id: t.resultKey!,
            code: t.code,
            queue: t.match?.mode,
            ratings,
            afk,
          })
        } catch {
          // Bookkeeping must never invalidate a completed round or rematch.
          console.warn('Could not record a completed match')
        }
      }
      return
    }
    broadcast(t, now, metrics)
  }
  if (t.next <= now) {
    metrics.skippedTicks += Math.floor((now - t.next) / stepMs) + 1
    t.next = now + stepMs
  }
}

export class Rooms {
  private readonly metrics = new RoomMetrics()
  private tables = new Map<string, Table>()
  private audience = new Audience()
  private links = new Map<Peer, { table: Table; seat: Seat }>()
  private factory: Factory

  constructor(
    factory: Factory,
    private readonly completed?: Completed,
    private readonly limits: { maxRooms: number; maxPerIp?: number; code?: string } = { maxRooms: 64 },
    private readonly closed?: (code: string, accountIds: readonly string[]) => void,
    private readonly readTier?: ReadTier,
  ) {
    this.factory = factory
  }

  diagnostics() {
    const m = this.metrics
    return {
      tickLateMs: m.tickLateMs.snapshot(),
      snapshotMs: m.snapshotMs.snapshot(),
      backlogBytes: m.backlogBytes.snapshot(),
      skippedFrames: m.skippedFrames,
      skippedTicks: m.skippedTicks,
    }
  }

  // The account bound at kickoff owns the seat even through bot takeover.
  // A private lobby instead follows the currently authenticated connection.
  rename(id: string, handle: string, now: number) {
    for (const t of this.tables.values()) {
      t.honors?.rename(id, handle)
      let changed = false
      for (const seat of t.seats) {
        const owner = t.match || t.game ? seat.accountId : seat.peer?.accountId
        if (owner !== id || seat.pick.name === handle) continue
        renameSeat(t, seat, handle)
        changed = true
      }
      if (changed) {
        announce(t, now)
        if (t.honors) for (const s of t.seats) if (t.game || s.pending) t.honors.send(s)
      }
    }
  }

  // A TV can share the current host's speech access. Seat keys stay
  // private and a replacement host takes effect on the next request.
  hostPeer(code: string) {
    const table = this.tables.get(code)
    return table?.seats.find((seat) => seat.key === table.host)?.peer
  }

  spectating(peer: Peer) {
    return this.audience.has(peer)
  }
  followBooth(key: string, ip: string, listener: BoothListener): (() => void) | undefined {
    return this.audience.followBooth(key, ip, listener)
  }
  linked(peer: Peer) {
    return this.links.has(peer) || this.audience.has(peer)
  }
  presence(peer: Peer) {
    const link = this.links.get(peer)
    if (!link || link.seat.pending) return
    const state = phase(link.table)
    if (state !== 'finished') return state
  }
  invitation(peer: Peer) {
    const link = this.links.get(peer)
    if (!link) return
    const { table: t, seat } = link
    const invite = openInvitation(t, seat)
    if (invite) return { key: invite.key, destination: { kind: 'room' as const, code: t.code, mode: t.mode } }
  }
  loading(peer: Peer, now: number) {
    const link = this.links.get(peer)
    return !!link && link.seat.ack === 0 && now < (link.table.loadingUntil ?? 0) && phase(link.table) === 'match'
  }
  directory(): Channel[] {
    return [...this.tables.values()].filter((t) => !t.match).map(channel)
  }

  // Internal only. Settlement follows the owners bound at acceptance or
  // kickoff, whereas presence follows the current authenticated sockets.
  summary(code: string): RoomSummary | undefined {
    const t = this.tables.get(code)
    if (!t) return
    const running = active(t)
    const accounts = new Set<string>()
    const members: RoomSummary['members'] = []
    for (const seat of t.seats) {
      if (seat.accountId) accounts.add(seat.accountId)
      if (!seat.peer || !this.presence(seat.peer)) continue
      const id = seat.peer.accountId
      const invite = inviteGeneration(t, seat, id)
      if (!isAccountId(id)) continue
      members.push({ id, key: seat.key, ...(invite && { invite }) })
    }
    const matchId = t.match?.matchId ?? t.resultKey
    return {
      channel: channel(t),
      expires: t.expires,
      ...(t.match && { queue: t.match.mode }),
      ...(matchId && { matchId }),
      active: running,
      accounts: [...accounts],
      members,
      hibernatable: hibernatable(t, running),
    }
  }

  saveLobby(code: string, peerKey: (peer: Peer) => string): RoomLobbyState | undefined {
    const t = this.tables.get(code)
    if (!t || !hibernatable(t)) return
    const seats: LobbySeat[] = []
    const ids = new Set<string>()
    for (const s of t.seats) {
      const { pick, key, token, ready, warmup } = s
      const saved: LobbySeat = { pick, key, token, ready, until: s.peer ? 0 : s.until }
      if (warmup) saved.warmup = warmup
      if (s.peer) {
        const peer = peerKey(s.peer)
        if (!peer || ids.has(peer)) return
        ids.add(peer)
        saved.peer = peer
        const accountId = s.peer.accountId
        const invite = inviteGeneration(t, s, accountId)
        if (accountId) saved.accountId = accountId
        if (invite) saved.invite = invite
      }
      seats.push(saved)
    }
    const { mode, host, banned, round, rules, expires, creatorIp, nudgeAt, aram } = t
    return structuredClone({
      version: 1, code, mode, host, banned, round, rules, expires, seats,
      ...(creatorIp !== undefined && { creatorIp }),
      ...(nudgeAt !== undefined && { nudgeAt }),
      ...(aram && { aram }),
    })
  }

  restoreLobby(state: RoomLobbyState, resolve: (id: string) => Peer | undefined, now: number): void {
    if (state.version !== 1 || !Number.isFinite(state.expires) || state.expires <= now) return
    if (!validCode(state.code) || this.tables.has(state.code)) return
    if (this.limits.code !== undefined && this.limits.code !== state.code) return
    const saved = structuredClone(state)
    const seats: Seat[] = []
    const peers = new Set<Peer>()
    for (const s of saved.seats) {
      const peer = s.peer ? resolve(s.peer) : undefined
      const seat = newSeat(s.pick, s.key, s.token)
      seat.warmup = s.warmup
      if (peer && peer.accountId === s.accountId && !this.linked(peer)) {
        if (peers.has(peer)) return
        peers.add(peer)
        seat.peer = peer
        seat.ready = s.ready
        if (s.invite) seat.invitation = { key: Symbol(), generation: s.invite, owner: s.accountId }
      } else {
        // A socket missing on wake has just disconnected. An existing
        // reservation keeps its original deadline across every later wake.
        seat.until = s.peer ? now + lobbyGrace : s.until
        if (seat.until <= now) continue
      }
      seats.push(seat)
    }
    if (!seats.length) return
    const t = this.create(saved.creatorIp, saved, now, saved.code)
    if (typeof t === 'string') return
    t.seats = seats
    t.host = saved.host
    t.round = saved.round
    t.banned = saved.banned
    t.rules = saved.rules
    t.aram = saved.aram
    t.nudgeAt = saved.nudgeAt
    t.expires = saved.expires
    for (const seat of seats) if (seat.peer) this.links.set(seat.peer, { table: t, seat })
    // The sockets already have their private baselines. Only recreate the
    // public feed for spectators that the transport will re-subscribe.
    announce(t, now, 'audience')
  }

  private drop(code: string) {
    const t = this.tables.get(code)
    if (!t) return
    this.tables.delete(code)
    t.audience.remove(code)
    if (t.match?.mode === 'ranked' && this.closed) {
      // A retained final frame can outlive the start of the next ranked round.
      const accounts = t.seats.flatMap((s) => s.accountId && !this.activeMatch(s.accountId) ? [s.accountId] : [])
      try {
        this.closed(code, accounts)
      } catch {
        console.warn('Could not clear a closed ranked match')
      }
    }
  }

  private create(
    creatorIp: string | undefined,
    cmd: Pick<Extract<Command, { type: 'create' }>, 'mode' | 'difficulty'>,
    now: number,
    code = this.limits.code,
  ): Table | Failure {
    const { maxRooms, maxPerIp } = this.limits
    if (this.tables.size >= maxRooms) return 'full'
    // The original creator owns the slot until the table drops, even after a host transfer.
    if (maxPerIp !== undefined) {
      let count = 0
      for (const table of this.tables.values()) if (table.creatorIp === creatorIp) count++
      if (count >= maxPerIp) return 'rate'
    }
    if (code !== undefined) {
      if (!validCode(code)) return 'invalid'
      if (this.tables.has(code)) return 'full'
    } else {
      do {
        code = generateRoomCode()
      } while (this.tables.has(code))
    }
    const table: Table = {
      code,
      creatorIp,
      readTier: this.readTier,
      mode: cmd.mode,
      audience: this.audience,
      seats: [],
      host: '',
      banned: [],
      round: 1,
      rules: { difficulty: cmd.difficulty ?? 'normal', draft: false },
      next: 0,
      expires: now + lobbyLifetime,
      history: [new Snapshots(), new Snapshots()],
    }
    this.tables.set(code, table)
    return table
  }

  private full() {
    // Once the ready check succeeds, reserve capacity through the timed draft.
    return [...this.tables.values()].filter((t) => phase(t) === 'match' || (t.match && !t.game)).length >= 8
  }

  launch(match: FoundMatch, now: number): string | undefined {
    const { mode, players, difficulty, matchId } = match
    if (!players.length || players.length > 10 || this.full()) return
    const ranked = mode === 'ranked'
    const accounts = new Set<string>()
    const peers = new Set<Peer>()
    const slots = new Set<string>()
    for (const { peer, accountId, pick, team, lane, mode: queued } of players) {
      if (queued !== mode || pick.bot !== undefined || peers.has(peer) || this.linked(peer)) return
      if (accountId !== peer.accountId || (ranked && !accountId)) return
      if (accountId !== undefined) {
        if (!isAccountId(accountId) || accounts.has(accountId) || this.activeMatch(accountId)) return
        accounts.add(accountId)
      }
      const slot = team + lane
      if ((team !== 0 && team !== 1) || !LANES.includes(lane) || slots.has(slot)) return
      slots.add(slot)
      peers.add(peer)
    }
    const t = this.create(players[0].peer.ip, { mode: ranked ? 'classic' : 'aram', difficulty }, now)
    if (typeof t === 'string') return
    // Record the same terminal timeline without publishing a feed to pinned or auto-follow TVs.
    t.audience = new Audience()
    t.match = { mode, matchId }
    t.rules.draft = ranked
    for (const { peer, accountId, pick, team, lane, stars, mmr } of players) {
      const seat = newSeat({ ...structuredClone(pick), name: peer.handle ?? pick.name.trim(), team, lane })
      seat.peer = peer
      seat.accountId = accountId
      if (match.tickets.some((ticket) => ticket.party && ticket.members.some((m) => m.peer === peer)))
        seat.regroup = true
      seat.rating = { stars, mmr }
      seat.warmup = true
      t.seats.push(seat)
      this.links.set(peer, { table: t, seat })
    }
    if (ranked) {
      t.draft = new PartyDraft(t.seats, now, 15_000)
      syncDraft(t)
    } else {
      startAramDraft(t)
      t.match.aramUntil = now + aramDraftMs
    }
    announce(t, now, 'all')
    return t.code
  }

  activeMatch(id: string): string | undefined {
    if (!isAccountId(id)) return
    for (const t of this.tables.values()) {
      if (t.match?.mode === 'ranked' && phase(t) !== 'finished' && t.seats.some((s) => s.accountId === id))
        return t.code
    }
  }

  reconnectRanked(peer: Peer, now: number): boolean {
    const accountId = peer.accountId
    if (this.linked(peer) || !accountId) return false
    const code = this.activeMatch(accountId)
    if (!code) return false
    const table = this.tables.get(code)!
    if (table.expires <= now) return false
    const seat = table.seats.find((s) => s.accountId === accountId)!
    seat.token = id(24)
    this.attach(peer, table, seat, now)
    return true
  }

  private start(t: Table, now: number) {
    const players = t.draft?.roster() ?? t.seats.map((seat) => structuredClone(seat.pick))
    const game = this.factory({
      mode: t.mode,
      ...(t.match?.mode === 'ranked' && { ranked: true }),
      players: t.aram ? aramRoster(t.aram, players) : players,
      difficulty: t.rules.difficulty,
      banned: [...t.banned],
      seed: randomInt(1, 2 ** 32),
    })
    t.game = game
    t.honors = undefined
    t.resultKey = t.match?.matchId ?? randomUUID()
    if (t.match) delete t.match.aramUntil
    // A first WebGL draw can block WebSocket pongs. Use a fixed window
    // per round, never extended by reconnects or incoming traffic.
    t.loadingUntil = now + 45_000
    t.draft = undefined
    t.aram = undefined
    t.seats.forEach((seat, i) => {
      seat.id = game.players[i]
      // Matchmaking binds credit at acceptance, even when a draft socket drops.
      if (!t.match) {
        const accountId = seat.peer?.accountId
        seat.accountId = isAccountId(accountId) ? accountId : undefined
      }
      if (!seat.peer) game.setBot(seat.id, true)
    })
    // Unanimous opt-in keeps mixed-version rooms on their normal clock.
    // The fixed deadline is also the next wake-up if a tab stops answering.
    const connected = t.seats.filter((seat) => seat.peer)
    if (connected.length && connected.every((seat) => seat.warmup)) t.preparing = new Set(connected)
    t.next = now + stepMs + (t.preparing ? 35_000 : 0)
    t.expires = now + 90 * 60_000
    announce(t, now)
    const ballot = (team: Team) => new TeamVote(t.mode, t.round, t.seats.filter(s => s.pick.team === team))
    t.votes = [ballot(0), ballot(1)]
    teamChanged(t, 0)
    teamChanged(t, 1)
    broadcast(t, now, this.metrics)
  }

  private attach(peer: Peer, table: Table, seat: Seat, now: number) {
    const old = seat.peer
    if (old) {
      // A network switch can leave the old transport half-open. Revoke its
      // authority before closing it, including for late close callbacks.
      this.links.delete(old)
      old.close()
      loaded(table, seat, now)
    }
    if (table.match) {
      if (inactive(seat, now)) seat.afk = true
      seat.inactiveSince = undefined
      seat.idle = false
    }
    seat.peer = peer
    seat.invitation = undefined
    const handle = peer.handle
    if (handle && (!table.game || seat.accountId === peer.accountId)) renameSeat(table, seat, handle)
    seat.queue = []
    seat.tick = -1
    this.links.set(peer, { table, seat })
    announce(table, now, seat)
    if (seat.pending || phase(table) === 'finished') table.honors?.send(seat)
    if (seat.pending) peer.send(seat.pending)
    if (table.game) {
      const game = table.game
      if (phase(table) === 'match') {
        game.setBot(seat.id, false)
        teamChanged(table, seat.pick.team)
      }
      const team = seat.pick.team
      const history = table.history[team]
      // An absent team may have no snapshot for this tick. Otherwise rejoin
      // the exact capture the other seats already have. In particular, never
      // initialize the predictor from a separately rounded live position.
      if (history.current?.tick !== game.world.tick) history.update(game.view(team))
      const frame = history.current!
      const restored = game.world.roster.find(hero => hero.id === seat.id)!
      // Ownership, name and the private draw clock can change between ticks.
      // None drives prediction. The next broadcast includes these changes for
      // the other seats along with the authoritative results of orders.clear.
      const units = frame.units.map(row => {
        if (row.id === restored.id) {
          const hero = { ...row, bot:restored.bot, name:restored.name }
          if (row.offer && restored.offer) hero.offer = { ...row.offer, until:restored.offer.until }
          return hero
        }
        return row.kind === 'clone' && row.owner === seat.id ? { ...row, name:restored.name } : row
      })
      peer.send(encode({ type:'frame', frame:{ ...frame, units }, id:seat.id, ack:seat.ack }))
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
    s.invitation = undefined
    loaded(t, s, now)
    if (phase(t) === 'match') {
      t.game!.setBot(s.id, true)
      teamChanged(t, s.pick.team)
    }
    if (t.match) {
      // A departure cannot cancel a draft, remove a human from settlement or
      // stop a ranked loss from being played out. Account resume survives leave.
      if (inactive(s, now)) s.afk = true
      s.inactiveSince = now
      s.until = Infinity
      if (leave) s.token = ''
      if (t.finishedAt !== undefined && !t.seats.some((other) => other.peer))
        t.expires = Math.min(t.expires, t.finishedAt + 60_000)
      announce(t, now)
      return
    }
    if (!t.draft) s.ready = false
    s.until = leave ? 0 : now + (t.game ? 90_000 : lobbyGrace)
    if (leave) s.token = ''
    this.prune(t, now)
  }

  private prune(t: Table, now: number) {
    for (const s of t.seats) if (!s.peer && s.until <= now) s.token = ''
    if (!t.game) {
      const size = t.seats.length
      t.seats = t.seats.filter((s) => s.token)
      if (t.draft && size !== t.seats.length) stopDraft(t)
    }
    if (t.finishedAt !== undefined && !t.seats.some((s) => s.peer)) {
      t.expires = Math.min(t.expires, Math.max(now, t.finishedAt + 60_000))
    }
    if (!t.seats.some((s) => s.peer || s.token)) {
      // Keep the delayed ending even when the last player closes the tab.
      if (phase(t) === 'lobby' || (phase(t) === 'match' && !this.needed(t, now))) this.drop(t.code)
    } else announce(t, now)
  }

  private needed(t: Table, now: number) {
    if (t.match || t.seats.some((s) => s.peer || s.token)) return true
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
        if (t.draft?.step(now)) {
          syncDraft(t)
          if (!t.match || !t.draft.locked) announce(t, now)
        }
        if (t.match && (t.draft?.locked || (t.match.aramUntil ?? Infinity) <= now)) this.start(t, now)
        if (phase(t) === 'match' && t.next <= now) {
          if (!this.needed(t, now)) this.drop(t.code)
          else advance(t, now, this.metrics, this.completed)
        }
      } catch (err) {
        console.error('Match stopped', err)
        this.expire(t, 'offline')
      }
    }
    this.audience.update(now)
    let next = this.audience.next(now)
    for (const t of this.tables.values()) {
      next = Math.min(next, t.expires, t.draft?.next ?? Infinity, t.match?.aramUntil ?? Infinity)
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
          if (this.audience.watching(t.code)) next = Math.min(next, t.next, this.audience.nextFrame(t.code, now))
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
    if (isQueueCommand(c)) return 'invalid'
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
      const seat = table?.seats.find((s) => s.token && s.token === c.token && (s.peer || s.until > now))
      if (!seat || !table || (table.match && (seat.accountId !== peer.accountId || table.expires <= now)))
        return 'expired'
      this.attach(peer, table, seat, now)
      return
    }
    if (c.type === 'create' || c.type === 'join') {
      if (link) return 'invalid'
      const t = c.type === 'create' ? this.create(peer.ip, c, now) : this.tables.get(c.code)
      if (typeof t === 'string') return t
      if (!t || t.match) return 'not-found'
      if (t.game || t.draft || t.aram) return 'started'
      if (t.seats.length >= lanes(t.mode).length * 2) return 'full'
      const seat = newSeat(free(t, { ...c.pick, name: peer.handle ?? c.pick.name.trim() }))
      t.seats.push(seat)
      this.attach(peer, t, seat, now)
      return
    }
    if (!link) return 'expired'
    const { table: t, seat: s } = link
    if (c.type === 'loaded') {
      // An old tab can finish painting after timeout or settlement.
      if (t.round === c.round) loaded(t, s, now)
      return
    }
    if (c.type === 'ping') {
      peer.send(encode({ type: 'pong', nonce: c.nonce }))
      return
    }
    if (c.type === 'like') {
      if (!t.honors || c.round !== t.honors.round || (!s.pending && phase(t) !== 'finished')) return 'invalid'
      return t.honors.like(s, c.target, t.game ? t.seats : t.seats.filter(other => other.pending))
    }
    if (c.type === 'surrender') {
      if (!t.votes || t.surrendered !== undefined || c.round !== t.round || phase(t) !== 'match') return 'invalid'
      const poll = t.votes[s.pick.team]
      const failure = poll.vote(s, t.game!.world.time, c.yes, c.vote)
      if (poll.passed) t.surrendered = s.pick.team
      return failure
    }
    if (c.type === 'rematch') {
      if (t.match) return 'invalid'
      if (phase(t) === 'match' || (!t.game && t.round === 1)) return 'invalid'
      // Duplicate rematch requests (including a lost acknowledgement)
      // never rebuild a lobby or clear anybody else's selections.
      returnToLobby(t, s, now)
      return
    }
    if (c.type === 'boost') {
      if (t.match || phase(t) !== 'match' || !t.game?.setBoost) return 'invalid'
      t.game.setBoost(s.id, c.enabled)
      return
    }
    if (c.type === 'input') {
      if (phase(t) !== 'match') return
      const last = s.queue.at(-1)
      if (c.seq <= (last?.seq ?? s.ack)) return
      if (c.input.signal) {
        if (!signalFits(c.input.signal, t.mode)) return 'invalid'
        if (!s.signalBudget.spend(now / 1000)) return 'rate'
      }
      if (c.input.sticker) {
        if (now < s.stickerReadyAt) return 'rate'
        s.stickerReadyAt = now + STICKER_COOLDOWN * 1000
      }
      let cmd = c.input
      if (cmd.action) {
        const group = actionGroup(cmd.action)
        let count = 0
        for (const { input } of s.queue) {
          if (!input.action || actionGroup(input.action) !== group || ++count < 4) continue
          if (group !== 'basic') return 'rate'
          // After a network stall several held attacks can arrive in one
          // tick. Acknowledge repeats in order, keeping any stick release.
          if (!cmd.move && !cmd.go && last) {
            last.seq = c.seq
            return
          }
          cmd = cmd.move ? { move: cmd.move } : { go: cmd.go }
          break
        }
      }
      // Consecutive stick samples before one 50ms step describe a single
      // desired heading. Actions and social inputs each keep their own sequence.
      let interrupt: Input | undefined
      if (last && !last.input.action && !isSocial(last.input) && !cmd.action && !isSocial(cmd)) {
        s.queue.pop()
        // A flick released inside one tick still cancels recall and chase.
        // Apply it immediately before its release, with no extra physics step.
        const m = cmd.move
        if (m && Math.hypot(m.x, m.z) <= 0.02) {
          const prev = last.input.move
          interrupt =
            last.input.go || (prev && Math.hypot(prev.x, prev.z) > 0.02) ? last.input : last.interrupt
        }
      }
      if (t.match && c.input.autoEmote === undefined && !c.input.sticker) {
        if (inactive(s, now)) s.afk = true
        if (s.idle) {
          t.game!.setBot(s.id, false)
          s.idle = false
          teamChanged(t, s.pick.team)
        }
        if (t.game!.world.tick > 0) s.inactiveSince = now
      }
      s.queue.push({ seq: c.seq, input: cmd, interrupt })
      return
    }
    if (t.game) return 'started'
    if (c.type === 'kick' || c.type === 'transfer' || c.type === 'nudge' || c.type === 'shuffle') {
      if (t.match) return 'started'
      if (t.host !== s.key) return 'host'
      if (s.pending) return 'not-ready'
      if (c.type === 'nudge') {
        if (t.draft || now < (t.nudgeAt ?? 0)) return t.draft ? 'started' : 'rate'
        const waiting = t.seats.filter(other => other !== s && other.peer && !other.pending && !other.ready)
        if (!waiting.length) return 'not-ready'
        t.nudgeAt = now + 5000
        for (const other of waiting) other.peer!.send(encode({ type: 'nudge' }))
        return
      }
      if (c.type === 'shuffle') {
        const failure = shuffleTeams(t)
        if (failure) return failure
      } else {
        const other = t.seats.find(seat => seat.key === c.key)
        if (!other || other === s) return 'invalid'
        if (c.type === 'transfer') {
          if (!other.peer || other.pending) return 'not-ready'
          t.host = other.key
          s.ready = false
        } else {
          // Revoke the link and token first. A late close or resume must
          // never remove the new occupant of the same lane.
          if (other.peer) this.links.delete(other.peer)
          other.token = ''
          other.invitation = undefined
          t.seats.splice(t.seats.indexOf(other), 1)
          if (t.draft) stopDraft(t)
          other.peer?.send(encode({ type: 'kicked' }))
        }
      }
      t.expires = now + lobbyLifetime
      announce(t, now)
      return
    }
    if (t.match) {
      if (t.draft && c.type !== 'draft') return 'started'
      if (t.aram && (now >= t.match.aramUntil! || (c.type !== 'aram' && c.type !== 'pick'))) return 'started'
    }
    if (s.pending) return 'not-ready'
    if (t.draft && c.type !== 'draft' && c.type !== 'rules' && c.type !== 'start') return 'started'
    switch (c.type) {
      case 'battlefield': {
        if (t.host !== s.key) return 'host'
        const error = changeBattlefield(t, c.mode)
        if (error) return error
        break
      }
      case 'rules':
        if (t.host !== s.key) return 'host'
        if ((t.mode !== 'classic' || t.draft) && c.rules.draft) return 'invalid'
        if (c.rules.draft !== t.rules.draft) stopDraft(t)
        if (c.rules.difficulty !== t.rules.difficulty) clearReady(t)
        t.rules = { ...c.rules }
        break
      case 'swap':
        if (t.host !== s.key) return 'host'
        if (t.aram) return 'started'
        for (const seat of t.seats) seat.pick.team = seat.pick.team === 0 ? 1 : 0
        clearReady(t)
        break
      case 'draft': {
        if (!t.draft) return 'invalid'
        const handle = peer.handle
        const pick = c.pick && handle ? { ...c.pick, name: handle } : c.pick
        const error = t.draft.choose(s.key, c.turn, c.hero, pick, now)
        if (error) return error
        syncDraft(t)
        if (t.match && t.draft.locked) {
          try {
            this.start(t, now)
          } catch {
            this.expire(t, 'offline')
          }
          return
        }
        break
      }
      case 'aram': {
        if (!t.aram) return 'invalid'
        const { team, lane } = s.pick
        const hero = changeAram(t.aram[team], LANES.indexOf(lane), c.current, c.hero)
        if (!hero) return 'invalid'
        assignAram(s, hero)
        break
      }
      case 'pick': {
        const p = { ...c.pick, name: peer.handle ?? c.pick.name.trim() }
        if (t.match && (p.bot !== undefined || p.name !== s.pick.name)) return 'invalid'
        if (t.mode === 'duel') p.lane = 'mid'
        if (t.aram && (p.team !== s.pick.team || p.lane !== s.pick.lane || p.hero !== s.pick.hero))
          return 'invalid'
        if (t.banned.includes(p.hero)) return 'banned'
        if (
          t.seats.some(
            (other) =>
              other !== s &&
              ((t.mode !== 'aram' && other.pick.hero === p.hero) ||
                (other.pick.team === p.team && other.pick.lane === p.lane)),
          )
        )
          return 'taken'
        s.pick = p
        s.ready = false
        break
      }
      case 'ban':
        if (t.mode === 'aram' || t.rules.draft) return 'invalid'
        if (t.host !== s.key) return 'host'
        if (t.seats.some((other) => other.pick.hero === c.hero)) return 'taken'
        if (t.banned.includes(c.hero)) t.banned = t.banned.filter((h) => h !== c.hero)
        else if (t.banned.length < (t.mode === 'classic' ? 2 : 1)) t.banned.push(c.hero)
        else return 'full'
        break
      case 'ready':
        s.ready = c.ready
        s.warmup = c.warmup
        break
      case 'start': {
        if (t.host !== s.key) return 'host'
        s.warmup = c.warmup
        if (t.draft && !t.draft.locked) return 'not-ready'
        if (
          t.seats.some((other) => other.pending || !other.peer || (!t.draft && other !== s && !other.ready))
        )
          return 'not-ready'
        if (t.rules.draft && !t.draft) {
          t.draft = new PartyDraft(t.seats, now)
          syncDraft(t)
          break
        }
        if (t.mode === 'aram' && !t.aram) {
          startAramDraft(t)
          break
        }
        if (this.full()) return 'full'
        this.start(t, now)
        return
      }
    }
    t.expires = now + lobbyLifetime
    announce(t, now)
  }
}
