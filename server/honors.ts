import { encodeReply, type Failure } from '../src/net/protocol.ts'
import type { Peer } from './rooms.ts'

type Participant = { key: string; id: number; accountId?: string; pick: { name: string } }
type Viewer = { key: string; peer?: Peer }

/** A room retains at most one result. Keep IDs independent from live seats:
 * the first person returning to a private lobby resets every unit ID. */
export class Honors {
  readonly round: number
  private players: { key: string; id: number; account?: string; name: string; likes: Set<string> }[]

  constructor(round: number, seats: Participant[]) {
    this.round = round
    this.players = seats.map(s => ({
      key: s.key, id: s.id, account: s.accountId, name: s.pick.name, likes: new Set(),
    }))
  }

  rename(account: string, name: string) {
    for (const p of this.players) if (p.account === account) p.name = name
  }

  send(viewer: Viewer, from?: number, to?: number) {
    const peer = viewer.peer
    if (!peer) return
    const me = this.players.find(p => p.key === viewer.key)
    if (!me) return
    const signedIn = me.account && me.account === peer.accountId
    peer.send(encodeReply({
      type: 'honors', round: this.round, from, to,
      players: this.players.map(p => ({
        id: p.id, liked: p.likes.has(me.key), likes: p.likes.size,
        handle: signedIn && p.account && p.account !== me.account ? p.name : undefined,
      })),
    }))
  }

  like(sender: Viewer, target: number, viewers: Viewer[]): Failure | undefined {
    const me = this.players.find(p => p.key === sender.key)
    const other = this.players.find(p => p.id === target)
    if (!me || !other || me === other || other.likes.has(me.key)) return 'invalid'
    other.likes.add(me.key)
    for (const viewer of viewers) this.send(viewer, me.id, target)
  }
}
