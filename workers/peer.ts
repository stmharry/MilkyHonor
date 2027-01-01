import { Bucket } from '../server/limits.ts'
import type { Peer } from '../server/rooms.ts'
import { validate } from '../server/validation.ts'
import { isPremium } from '../src/meta/cosmetics.ts'
import { VersionMismatch } from '../src/net/binary.ts'
import { decodeCommand, type Command, type Failure } from '../src/net/protocol.ts'
import { itemList } from '../src/sim/items.ts'
import { close, type Attachment } from './transport.ts'
import { ipKey } from './visitors.ts'
import type { D1Connection } from './db.ts'

const items = new Set<string>(itemList.map((i) => i.id))

/** A socket is represented by the same Peer instance for the whole lifetime
 * of a DO activation. Only the validated identity projection is attached. */
export class SocketPeer implements Peer {
  private messages = new Bucket(90, 144)
  private control = new Bucket(12, 4)
  private probes = new Bucket(3, 1)
  private violations = new Bucket(8, 1)
  readonly state: Attachment
  readonly network: string

  constructor(
    readonly ws: WebSocket,
    state?: Attachment,
  ) {
    this.state = state ?? ws.deserializeAttachment()
    this.network = ipKey(this.state.client.ip)
    if (state) this.save()
  }

  get id() {
    return this.state.client.id
  }
  get ip() {
    return this.state.client.ip
  }
  get accountId() {
    const client = this.state.client
    if (client.expires && client.expires > Date.now()) return client.accountId
  }
  get handle() {
    return this.accountId ? this.state.client.handle : undefined
  }
  save() {
    this.ws.serializeAttachment(this.state)
  }
  buffered() {
    return this.ws.bufferedAmount ?? 0
  }
  close() {
    close(this.ws, 4001)
  }
  send(data: string | Uint8Array) {
    if (this.buffered() > 512 * 1024) return close(this.ws, 4002)
    if (this.ws.readyState !== 1) return
    try {
      this.ws.send(data)
    } catch {
      close(this.ws, 4002)
    }
  }
  error(code: Failure) {
    this.send(JSON.stringify({ type: 'error', code }))
  }

  read(message: string | ArrayBuffer): Command | undefined {
    const now = Date.now()
    const fail = (code: Failure) => {
      if (this.violations.take(now)) this.error(code)
      else close(this.ws, 4002)
      return undefined
    }
    if (this.ws.readyState !== 1) return
    if (!this.messages.take(now)) return fail('rate')
    if (this.state.client.accountId && !this.accountId) return void this.close()
    let cmd: Command
    try {
      if (typeof message === 'string' ? message.length > 4096 : message.byteLength > 4096) return fail('invalid')
      cmd = decodeCommand(message)
      if (!validate(cmd, items)) return fail('invalid')
    } catch (err) {
      return fail(err instanceof VersionMismatch ? 'version' : 'invalid')
    }
    if (cmd.type === 'ping') {
      if (!this.probes.take(now)) return fail('rate')
    } else if (cmd.type !== 'input' && cmd.type !== 'leave' && !this.control.take(now)) return fail('rate')
    if ((cmd.type === 'create' || cmd.type === 'join') && this.accountId && !this.handle) return fail('invalid')
    if ('pick' in cmd && cmd.pick) {
      const { pick } = cmd
      const owned = this.accountId ? this.state.client.owned : undefined
      if (pick.signature && !owned?.includes(pick.signature)) delete pick.signature
      if (pick.recall && isPremium(pick.recall) && !owned?.includes(pick.recall)) delete pick.recall
      if (pick.skin && isPremium(pick.skin) && !owned?.includes(pick.skin)) delete pick.skin
    }
    return cmd
  }
}

export function restoreSockets(ctx: DurableObjectState) {
  return new Map(ctx.getWebSockets('peer').map((ws) => [ws, new SocketPeer(ws)]))
}

// Revocation is checked outside the simulation and before non-repeatable
// admissions. Distinct sessions can belong to the same account.
export async function checkSessions(db: D1Connection, peers: SocketPeer[]) {
  const keys = [...new Set(peers.flatMap((p) => p.state.client.sessionKey ?? []))]
  if (!keys.length) return
  const rows = await db
    .prepare('SELECT key FROM sessions WHERE expires > ? AND key IN (SELECT value FROM json_each(?))')
    .bind(Date.now(), JSON.stringify(keys))
    .all<{ key: string }>()
  const valid = new Set(rows.results.map((r) => r.key))
  for (const peer of peers) {
    const key = peer.state.client.sessionKey
    if (key && !valid.has(key)) {
      peer.state.client.expires = 0
      peer.save()
      peer.close()
    }
  }
}
