import type { Frame, Team } from '../src/sim/types.ts'
import type { LivePresence } from './presence.ts'
import type { Accounts } from './accounts.ts'

type Seat = { seat: number; team: Team; account: string }
type Result = { players: Seat[]; expires: number }
export type RecentTeamsState = { version: 1; results: [string, Result][] }

// A result identifies a game, never an account. Retain only the server's
// verified seats long enough to act on the outcome, not a copy of the frame.
export class RecentTeams {
  private results = new Map<string, Result>()
  constructor(private now = Date.now) {}

  exportState(): RecentTeamsState {
    return { version: 1, results: structuredClone([...this.results]) }
  }

  importState(state: RecentTeamsState) {
    if (state.version !== 1) throw Error('Unsupported recent teams state')
    this.results = new Map(structuredClone(state.results))
  }

  record(match: string, frame: Frame, seats: ReadonlyMap<number, string>) {
    if (frame.winner === null || this.results.has(match)) return
    const players: Seat[] = []
    for (const { id, team, bot } of frame.roster) {
      const account = seats.get(id)
      if (account && !bot && (team === 0 || team === 1)) players.push({ seat: id, team, account })
    }
    this.recordSeats(match, players)
  }

  // Only the host's terminal summary may supply human seats.
  recordSeats(matchId: string, players: Seat[]) {
    if (this.results.has(matchId)) return
    const unique: Seat[] = []
    const seen = new Set<string>()
    const occupied = new Set<number>()
    for (const { seat, team, account } of players) {
      if (!account || (team !== 0 && team !== 1) || seen.has(account)) continue
      if (!Number.isSafeInteger(seat) || occupied.has(seat)) continue
      seen.add(account)
      occupied.add(seat)
      unique.push({ seat, team, account })
    }
    if (unique.length < 2) return
    const now = this.now()
    for (const [id, result] of this.results) {
      if (result.expires > now && this.results.size < 512) break
      this.results.delete(id)
    }
    this.results.set(matchId, { players: unique, expires: now + 30 * 60_000 })
  }

  private teammates(id: string, match: string) {
    const result = this.results.get(match)
    if (!result || this.now() >= result.expires) return []
    const me = result.players.find((p) => p.account === id)
    return me ? result.players.filter((p) => p !== me && p.team === me.team) : []
  }

  async suggestions(accounts: Pick<Accounts, 'friends' | 'handleFor'>, id: string, match: string) {
    const known = new Set(await accounts.friends(id))
    return this.teammates(id, match).flatMap(({ seat, account }) => {
      const name = accounts.handleFor(account)
      return name && !known.has(account) ? [{ seat, name }] : []
    })
  }

  async add(accounts: Pick<Accounts, 'setFriend'>, id: string, match: string, seat: number) {
    const player = this.teammates(id, match).find((p) => p.seat === seat)
    return !!player && accounts.setFriend(id, player.account, true)
  }
}

export async function friendNames(accounts: Pick<Accounts, 'social'>, id: string) {
  const reply = await accounts.social(id)
  return reply.ok ? reply.state.friends.map((card) => card.name).sort() : []
}

export async function removeFriend(
  accounts: Pick<Accounts, 'social'>,
  id: string,
  name: string,
  live?: LivePresence,
) {
  return (await accounts.social(id, { kind: 'remove', name }, live)).ok
}
