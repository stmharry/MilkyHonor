import { createGameServer } from '../server/index.ts'
import { initialRanked } from '../server/season.ts'
import { Profile } from '../src/meta/profile.ts'

// Supply both account states even on reloads controlled by the offline worker.
export function accountHost() {
  const game = createGameServer()
  const { server } = game
  const [serve] = server.listeners('request')
  const auth = { enabled: true, user: null }
  const status = { queues: { ranked: 3, aram: 2 } }
  const fixtures = new Map([
    ['/auth/status', auth],
    ['/api/ranked/status', status],
    [
      '/api/ranked/leaderboard',
      {
        season: 1,
        top: Array.from({ length: 50 }, (_, i) => ({
          position: i + 1,
          name: i ? 'Player ' + (i + 1) : 'Mint Leaf',
          avatar: 'frog',
          stars: 50 - i,
          wins: 70 - i,
          losses: 10,
          mvps: 5,
        })),
      },
    ],
  ])
  server.off('request', serve)
  server.on('request', async (req, res) => {
    const data = fixtures.get(req.url)
    // A signed-in player can equip a preview. Acknowledge the write with
    // the same fixture that supplied the account on the preceding read.
    if (
      req.method === 'PUT' &&
      req.url === '/api/profile' &&
      data &&
      req.headers['x-milky-account'] === data.user.id
    ) {
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      const { profile, baseRevision } = JSON.parse(Buffer.concat(chunks).toString())
      if (baseRevision !== data.revision) res.statusCode = 409
      else {
        data.profile = profile
        data.revision++
        data.updatedAt++
      }
    } else if (req.method !== 'GET' || !data) return serve.call(server, req, res)
    res.writeHead(res.statusCode, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(data))
  })
  game.signIn = () => {
    auth.user = { id: 'a'.repeat(24), name: 'Mint Leaf', picture: '' }
    status.ranked = initialRanked()
    const profile = new Profile({ getItem: () => null, setItem() {} }).save
    const snapshot = {
      user: auth.user,
      profile: { ...profile, coins: 4200 },
      revision: 1,
      updatedAt: 1,
      welcomeGranted: true,
      ranked: status.ranked,
    }
    fixtures.set('/api/profile', snapshot)
    return snapshot
  }
  game.activeMatch = (active) => {
    if (active) status.activeMatchCode = '1624'
    else delete status.activeMatchCode
  }
  game.setRankedCount = (count) => {
    status.queues.ranked = count
  }
  return game
}

// Keep one guest in the real search until Cancel. On software WebGL a
// screen capture can outlast ARAM's 15-second solo backfill timer.
export function holdGuestSearch(page) {
  return page.routeWebSocket('**/ws', (socket) => {
    const server = socket.connectToServer()
    socket.onMessage((message) => {
      const entry = typeof message === 'string' && JSON.parse(message)
      if (entry.type === 'queue:join' && entry.mode === 'aram') {
        server.send(JSON.stringify({ ...entry, allowBots: false }))
      } else server.send(message)
    })
  })
}
