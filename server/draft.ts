import { draftBot } from '../src/meta/draft.ts'
import type { DraftState } from '../src/net/api.ts'
import type { Failure } from '../src/net/protocol.ts'
import { heroes } from '../src/sim/heroes.ts'
import { lanePresets } from '../src/sim/items/lane.ts'
import { HERO_IDS, LANES, type HeroId, type Lane, type PickConfig, type Team } from '../src/sim/types.ts'

const teams = [0, 1] as const
type Seat = { key: string; pick: PickConfig }
type Slot = { team: Team; seat?: Seat; lane: Lane; pick?: PickConfig }
type Turn = Slot | { team: Team; seat?: Seat; lane?: never }

function automaticPick(slot: Slot, hero: HeroId): PickConfig {
  const { team, lane, seat } = slot
  if (seat?.pick.hero === hero) return seat.pick
  const pick = draftBot({ team, lane, hero })
  if (!seat) return pick
  // A timed-out player whose preferred hero was taken still needs a human plan.
  return { ...pick, bot: false, name: seat.pick.name, build: lanePresets(hero, 'classic', lane)[0].build }
}

export class PartyDraft {
  private readonly bans: HeroId[] = []
  private readonly turns: Turn[]
  private readonly slots: Slot[]
  private readonly players: Slot[]
  private turn = 0
  private started: number

  constructor(seats: Seat[], now: number, private readonly turnMs = 18_000) {
    // Room seats also contain private connection state. Keep only the public key and preference.
    const humans = seats.map(({ key, pick }) => ({ key, pick: structuredClone(pick) }))
    const captains = teams.map((team) => ({ team, seat: humans.find((s) => s.pick.team === team) }))
    this.slots = LANES.flatMap((lane, i) =>
      (i % 2 ? [...teams].reverse() : teams).map((team) => ({
        team,
        lane,
        seat: humans.find((s) => s.pick.team === team && s.pick.lane === lane),
      })),
    )
    this.turns = [...captains, ...this.slots]
    // Match player IDs follow room order, independent of draft order.
    this.players = [
      ...humans.map((s) => this.slots.find((slot) => slot.seat === s)!),
      ...this.slots.filter((slot) => !slot.seat),
    ]
    this.started = now
    this.step(now)
  }

  private get current(): Turn {
    return this.turns[this.turn]
  }

  get next() {
    if (this.locked) return Infinity
    return this.started + (this.current.seat ? this.turnMs : 0)
  }

  get banned() {
    return [...this.bans]
  }

  get locked() {
    return this.turn === this.turns.length
  }

  view(now: number): DraftState {
    const slots = this.slots.map(({ team, lane, seat, pick }) => ({
      team,
      lane,
      ...(seat && { key: seat.key }),
      ...(pick && { hero: pick.hero }),
    }))
    const turn = this.turn
    if (this.locked) return { stage: 'locked', turn, team: this.turns[turn - 1].team, remainingMs: 0, slots }
    const { team, lane, seat } = this.current
    return {
      stage: lane ? 'pick' : 'ban',
      turn,
      team,
      key: seat!.key,
      ...(lane && { lane }),
      remainingMs: Math.max(0, this.next - now),
      slots,
    }
  }

  private automaticHero(): HeroId {
    const { lane, seat } = this.current
    const pool = HERO_IDS.filter((id) => !this.bans.includes(id) && !this.slots.some((s) => s.pick?.hero === id))
    if (lane && seat && pool.includes(seat.pick.hero)) return seat.pick.hero
    // Leave pending human preferences available when possible, and save flex heroes for later lanes.
    const free = pool.filter((id) => !this.slots.some((s) => !s.pick && s.seat?.pick.hero === id))
    if (!lane) return free[0] ?? pool[0]
    const fits = (id: HeroId) => heroes[id].lanes.includes(lane)
    return (
      free.find((id) => fits(id) && heroes[id].lanes.length === 1) ??
      free.find(fits) ??
      pool.find(fits) ??
      free[0] ??
      pool[0]
    )
  }

  private commit(now: number, hero: HeroId, pick?: PickConfig) {
    const slot = this.current
    if (slot.lane) slot.pick = pick ? structuredClone(pick) : automaticPick(slot, hero)
    else this.bans.push(hero)
    this.turn++
    this.started = now
  }

  step(now: number): boolean {
    const before = this.turn
    // An overdue turn ended at its deadline, even when the server woke up later.
    while (!this.locked && this.next <= now) this.commit(this.next, this.automaticHero())
    return this.turn !== before
  }

  choose(key: string, turn: number, hero: HeroId, pick: PickConfig | undefined, now: number): Failure | undefined {
    if (this.locked || turn !== this.turn || now >= this.next || now < this.started) return 'invalid'
    const { seat, team, lane } = this.current
    if (!seat || key !== seat.key || !HERO_IDS.includes(hero)) return 'invalid'
    if (this.bans.includes(hero)) return 'banned'
    if (this.slots.some((s) => s.pick?.hero === hero)) return 'taken'
    if (lane) {
      if (!pick || pick.bot !== undefined || pick.hero !== hero) return 'invalid'
      if (pick.team !== team || pick.lane !== lane || pick.name !== seat.pick.name) return 'invalid'
    } else if (pick !== undefined) return 'invalid'
    this.commit(now, hero, pick)
    this.step(now)
  }

  rename(key: string, name: string) {
    const slot = this.slots.find((slot) => slot.seat?.key === key)
    if (!slot?.seat) return
    slot.seat.pick.name = name
    if (slot.pick) slot.pick.name = name
  }

  roster(): PickConfig[] {
    if (!this.locked) throw new Error('Draft is still in progress')
    return structuredClone(this.players.map((slot) => slot.pick!))
  }
}
