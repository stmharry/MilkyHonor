import type { Command } from '../src/net/protocol.ts'
import { encodeCommand } from '../src/net/protocol.ts'
import type { Directory } from './directory.ts'
import type { SocketPeer } from './peer.ts'
import { close, privateRequest, service, type RoomServices, type Route } from './transport.ts'

// Only old callers without a route hint and unpinned TVs use this adapter.
// New players, reconnects and pinned TVs use a single end-to-end upgrade.
export class Relay {
  private readonly links = new Map<SocketPeer, { socket?: WebSocket; route: Route; active: boolean }>()
  constructor(
    private env: RoomServices,
    private directory: Directory,
  ) {}

  linked(peer: SocketPeer) {
    return this.links.has(peer) || !!peer.state.watch
  }
  disconnect(peer: SocketPeer) {
    const link = this.links.get(peer)
    this.links.delete(peer)
    if (link?.socket) close(link.socket)
  }

  auto(peer: SocketPeer) {
    const command = peer.state.watch
    if (!command || command.code) return
    const next = this.directory.watch()
    const link = this.links.get(peer)
    if (link?.active || (link && next?.generation === link.route.generation)) return
    if (link) this.disconnect(peer)
    if (next) return this.open(peer, command, next)
    peer.send(JSON.stringify({ type: 'watch', auto: true, delay: command.delay ?? 0 }))
  }

  async handle(peer: SocketPeer, command: Command) {
    const link = this.links.get(peer)
    if (link) {
      if (!link.socket) return peer.error('rate')
      link.socket.send(encodeCommand(command))
      if (command.type === 'leave') {
        delete peer.state.watch
        peer.save()
        this.disconnect(peer)
      }
      return
    }
    if (command.type === 'spectate' && !command.code) {
      peer.state.watch = command
      peer.save()
      return this.auto(peer)
    }
    if (command.type === 'leave') {
      delete peer.state.watch
      peer.save()
      return
    }
    if (command.type === 'create') {
      const code = this.directory.reserve(peer.ip)
      if (!code) return peer.error('rate')
      const route = await this.directory.allocate(code)
      return this.open(peer, command, route)
    }
    if ((command.type === 'resume' || command.type === 'join' || command.type === 'spectate') && command.code) {
      const route = this.directory.lookup(command.code)
      if (!route) return peer.error(command.type === 'resume' ? 'expired' : 'not-found')
      return this.open(peer, command, route)
    }
    peer.error('invalid')
  }

  private async open(peer: SocketPeer, command: Command, route: Route) {
    const link: { socket?: WebSocket; route: Route; active: boolean } = { route, active: false }
    this.links.set(peer, link)
    const current = () => this.links.get(peer) === link
    const state = { client: peer.state.client, create: command.type === 'create' }
    const response = await service(this.env, route).fetch(privateRequest('/ws', state, route, true))
    const ws = response.webSocket
    if (!ws) {
      this.links.delete(peer)
      return peer.error('offline')
    }
    ws.binaryType = 'arraybuffer'
    ws.accept()
    if (!current() || peer.ws.readyState !== 1) return close(ws)
    link.socket = ws
    ws.addEventListener('message', ({ data }) => {
      if (!current()) return
      if (typeof data === 'string' && peer.state.watch) {
        const msg = JSON.parse(data)
        if (msg.type === 'watch') {
          link.active = msg.room?.phase === 'match' || msg.room?.phase === 'finished'
          if (!msg.room) {
            this.disconnect(peer)
            void this.auto(peer)?.catch(() => peer.close())
            return
          }
        }
      }
      peer.send(typeof data === 'string' ? data : new Uint8Array(data))
    })
    const lost = () => {
      if (!current()) return
      this.links.delete(peer)
      peer.close()
    }
    ws.addEventListener('close', lost)
    ws.addEventListener('error', lost)
    ws.send(encodeCommand(command))
  }
}
