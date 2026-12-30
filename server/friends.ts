import type { Frame, Team } from '../src/sim/types.ts'
import type { Accounts } from './accounts.ts'

type Seat = { seat: number; team: Team; account: string }
type Result = { players: Seat[]; expires: number }

// A result identifies a game, never an account. Retain only the server's
// verified seats long enough to act on the outcome, not a copy of the frame.
export class RecentTeams {
  private results = new Map<string, Result>()
  constructor(private now = Date.now) {}

  record(match: string, frame: Frame, seats: ReadonlyMap<number, string>) {
    if (frame.winner === null || this.results.has(match)) return
    const players: Seat[] = []
    const seen = new Set<string>()
    for (const { id, team, bot } of frame.roster) {
      const account = seats.get(id)
      if (!account || bot || (team !== 0 && team !== 1) || seen.has(account)) continue
      seen.add(account)
      players.push({ seat: id, team, account })
    }
    if (players.length < 2) return
    const now = this.now()
    for (const [id, result] of this.results) {
      if (result.expires > now && this.results.size < 512) break
      this.results.delete(id)
    }
    this.results.set(match, { players, expires: now + 30 * 60_000 })
  }

  private teammates(id: string, match: string) {
    const result = this.results.get(match)
    if (!result || this.now() >= result.expires) return []
    const me = result.players.find((p) => p.account === id)
    return me ? result.players.filter((p) => p !== me && p.team === me.team) : []
  }

  async suggestions(accounts: Accounts, id: string, match: string) {
    const known = new Set(await accounts.friends(id))
    return this.teammates(id, match).flatMap(({ seat, account }) => {
      const name = accounts.handleFor(account)
      return name && !known.has(account) ? [{ seat, name }] : []
    })
  }

  async add(accounts: Accounts, id: string, match: string, seat: number) {
    const player = this.teammates(id, match).find((p) => p.seat === seat)
    return !!player && accounts.setFriend(id, player.account, true)
  }
}

export async function friendNames(accounts: Accounts, id: string) {
  const ids = await accounts.friends(id)
  return ids.flatMap((friend) => accounts.handleFor(friend) ?? []).sort()
}

export async function removeFriend(accounts: Accounts, id: string, name: string) {
  const ids = await accounts.friends(id)
  const friend = ids.find((other) => accounts.handleFor(other) === name)
  return !!friend && accounts.setFriend(id, friend, false)
}
