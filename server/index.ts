import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { realpathSync } from 'node:fs'
import { renderANSI, renderUnicodeCompact } from 'uqr'
import { Game } from '../src/sim/game.ts'
import { itemList } from '../src/sim/items.ts'
import { createHost } from './http.ts'
import { MatchHistory } from './history.ts'
import { directory } from './lan.ts'
import { hostPolicy } from './access.ts'

// Embedded hosts and test clients are isolated. Only the normal CLI host
// opens the machine's saved games.
export function createGameServer(dist = process.env.DIST || 'dist', history?: MatchHistory) {
  return createHost(
    resolve(dist),
    (options) => new Game(options),
    new Set(itemList.map((i) => i.id)),
    undefined,
    history,
  )
}

export function startHost() {
  const host = process.env.HOST || '0.0.0.0'
  const port = Number(process.env.PORT ?? 7865)
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid PORT')
  const persistent = process.env.MILKY_HISTORY !== 'off'
  const game = createGameServer(undefined, new MatchHistory(persistent ? undefined : null))
  game.server.once('error', (error: NodeJS.ErrnoException) => {
    console.error(
      error.code === 'EADDRINUSE'
        ? 'Port ' + port + ' is in use. Choose another PORT or stop the previous game server.'
        : error.message,
    )
    process.exitCode = 1
  })
  game.server.listen(port, host, () => {
    const address = game.server.address()
    if (!address || typeof address === 'string') return
    const policy = hostPolicy()
    const lan = directory(address.port, [], policy)
    const all = host === '0.0.0.0' || host === '::'
    const base = policy.isPublic || all
      ? lan.urls[0]
      : 'http://' + (host.includes(':') ? '[' + host + ']' : host) + ':' + address.port + '/'
    console.log('\n奶蛙榮耀 · Honor of Milky')
    console.log('玩家 · Players       ' + base)
    if (!policy.isPublic && all) {
      console.log('Bonjour              http://' + lan.hostname + ':' + lan.port + '/')
      for (const url of lan.urls.slice(1)) console.log('Other LAN            ' + url)
    }
    console.log('觀戰 · Broadcast     ' + base + '?spectate=1')
    if (!policy.isPublic && (all || host === '127.0.0.1'))
      console.log('Local screen         http://localhost:' + lan.port + '/?spectate=1')
    if (process.env.QR !== '0') {
      console.log('\n掃碼加入 · Scan to play')
      console.log(
        (process.stdout.isTTY && !process.env.NO_COLOR ? renderANSI : renderUnicodeCompact)(base, {
          border: 4,
        }),
      )
    }
    console.log(
      persistent
        ? '聚會戰報 · Last 200 matches saved on this host. Use MILKY_HISTORY=off for memory only.'
        : '聚會戰報 · Match reports in memory only.',
    )
    console.log('Ctrl+C to stop\n')
  })
  const shutdown = () =>
    void game.close().catch(() => {
      console.error('Unsaved match reports at shutdown')
      process.exitCode = 1
    })
  process.once('SIGINT', shutdown)
  process.once('SIGTERM', shutdown)
  game.server.once('close', () => {
    process.off('SIGINT', shutdown)
    process.off('SIGTERM', shutdown)
  })
  return game
}

if (process.argv[1] && pathToFileURL(realpathSync(resolve(process.argv[1]))).href === import.meta.url)
  startHost()
