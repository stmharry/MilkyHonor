import { hostname, networkInterfaces, type NetworkInterfaceInfo } from 'node:os'
import type { Channel } from '../src/broadcast/types.ts'

export type Adapters = Record<
  string,
  Pick<NetworkInterfaceInfo, 'address' | 'internal' | 'family'>[] | undefined
>

// Prefer actual Wi-Fi or Ethernet over containers, VPN tunnels and link-local
// interfaces. Do not put a device's full interface list into a room invitation.
export function addresses(adapters: Adapters): string[] {
  const candidates: Array<{ ip: string; virtual: boolean; rank: number }> = []
  for (const [name, entries] of Object.entries(adapters)) {
    const virtual =
      /^(utun|tun|tap|tailscale|wg\d|bridge|br-|virbr|vmnet|vbox|docker|veth|awdl|llw|p2p|zt|cni|lo\d|gif|stf|vEthernet)/i.test(
        name,
      )
    for (const info of entries ?? []) {
      const ip = info.address
      if (info.internal || info.family !== 'IPv4' || /^(127|0|22[4-9]|23\d|24\d|25\d)\./.test(ip)) continue
      const local = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip)
      const link = ip.startsWith('169.254.')
      const wifi = /^(en\d|enp|ens|eno|enx|eth|wi-?fi|ethernet|wl)/i.test(name)
      const rank = (local ? 16 : link ? -16 : 0) + (wifi ? 4 : 0) + (name === 'en0' ? 2 : 0)
      candidates.push({ ip, virtual, rank })
    }
  }
  const primary = candidates.filter((c) => !c.virtual && !c.ip.startsWith('169.254.'))
  const list = primary.length ? primary : candidates
  return [...new Set(list.sort((a, b) => b.rank - a.rank).map((c) => c.ip))]
}

export function directory(port: number, rooms: Channel[], policy: { isPublic: boolean; primary: string }) {
  if (!policy.isPublic) return discover(port, rooms)
  // Do not enumerate the VM's interfaces, even for the host's startup QR.
  const primary = policy.primary
  return { public: true, primary, hostname: primary, port: 443, urls: ['https://' + primary + '/'], rooms }
}

export function discover(
  port: number,
  rooms: Channel[],
  adapters: Adapters = networkInterfaces(),
  name = hostname(),
) {
  const ips = addresses(adapters)
  const primary = ips[0] ?? '127.0.0.1'
  const short = name
    .split('.')[0]
    .replace(/[^a-zA-Z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return {
    port,
    primary,
    urls: (ips.length ? ips : [primary]).map((ip) => 'http://' + ip + ':' + port + '/'),
    hostname: short ? short + '.local' : 'localhost',
    rooms,
  }
}
