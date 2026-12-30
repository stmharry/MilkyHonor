import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test, type TestContext } from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { MatchHistory } from '../server/history.ts'
import { createHost } from '../server/http.ts'
import { encodeCommand, decodeReply, type Command, type Reply } from '../src/net/protocol.ts'
import { isHistoryList, isPartyBoard, isSavedMatch } from '../src/broadcast/history-valid.ts'
import { Game } from '../src/sim/game.ts'
import { Rooms } from '../server/rooms.ts'
import type { Mode, PickConfig } from '../src/sim/types.ts'

const pick: PickConfig = {
  name: '蛙蛙 🐸',
  hero: 'frog',
  team: 0,
  lane: 'clash',
  spell: 'flash',
  runes: ['force'],
  build: ['knife'],
}
const waitFor = async (fn: () => boolean) => {
  const deadline = Date.now() + 6000
  while (!fn()) {
    assert(Date.now() < deadline, 'expected socket state')
    await wait(15)
  }
}
const pages = 'https://www.stmharry.io'

async function run(t: TestContext, file: string | null = null) {
  const history = new MatchHistory(file)
  let closed = false
  let finish = false
  const game = createHost(
    resolve('dist'),
    (options) => {
      const g = new Game({ ...options, seed: 228 })
      const step = g.step.bind(g)
      g.step = () => {
        step()
        if (!finish) return
        finish = false
        const self = g.world.roster[0]
        const enemy = g.world.roster.find((u) => u.team !== self.team)!
        g.combat.damage(self, enemy, 100000, { type: 'true' })
        g.down(
          g.world.units.find((u) => u.kind === 'crystal' && u.team !== self.team)!,
          self,
        )
      }
      return g
    },
    new Set(['knife']),
    undefined,
    history,
  )
  game.server.listen(0, '127.0.0.1')
  await once(game.server, 'listening')
  const address = game.server.address()
  assert(address && typeof address !== 'string')
  const base = 'http://127.0.0.1:' + address.port
  const close = async () => {
    if (!closed) {
      closed = true
      await game.close()
    }
  }
  t.after(close)
  const get = (path: string, origin?: string, method = 'GET') =>
    fetch(base + path, { headers: origin ? { origin } : {}, method })
  const player = async (mode: Mode) => {
    const socket = new WebSocket(base.replace('http:', 'ws:') + '/ws')
    socket.binaryType = 'arraybuffer'
    const replies: Reply[] = []
    socket.onmessage = (e) => {
      replies.push(decodeReply(e.data))
    }
    await once(socket, 'open')
    const send = (cmd: Command) => socket.send(encodeCommand(cmd))
    send({ type: 'create', mode, pick })
    await waitFor(() => replies.some((m) => m.type === 'room'))
    const initial = replies.find((m) => m.type === 'room')!
    assert(initial.type === 'room' && initial.token)
    const start = async () => {
      const head = replies.length
      send({ type: 'start' })
      await waitFor(() => replies.slice(head).some((m) => m.type === 'frame'))
      send({ type: 'boost', enabled: true })
    }
    const end = async () => {
      const head = replies.length
      finish = true
      await waitFor(() => replies.slice(head).some((m) => m.type === 'room' && m.room.phase === 'finished'))
    }
    return { send, socket, initial, start, end }
  }
  return { history, get, base, player, close }
}

test('host reports are read only, same origin or Pages, with no stale caching or implicit file serving', async (t) => {
  const { get, base } = await run(t)
  for (const path of ['/history', '/leaderboard']) {
    for (const origin of [undefined, base, pages, 'https://stmharry.github.io']) {
      const reply = await get(path, origin)
      assert.equal(reply.status, 200)
      assert.equal(reply.headers.get('access-control-allow-origin'), origin ?? null)
      assert.equal(reply.headers.get('vary'), 'Origin')
      assert.match(reply.headers.get('cache-control')!, /no-store/)
      assert.match(reply.headers.get('content-type')!, /application\/json/)
      const data = await reply.json()
      if (path === '/history') assert.deepEqual(data, { matches: [] })
      else {
        assert(isPartyBoard(data))
        assert.equal(data.games, 0)
      }
    }
    const preflight = await get(path, pages, 'OPTIONS')
    assert.equal(preflight.status, 204)
    assert.equal(preflight.headers.get('access-control-allow-methods'), 'GET, HEAD')
    const head = await get(path, pages, 'HEAD')
    assert.equal(head.status, 200)
    assert(Number(head.headers.get('content-length')) > 0)
    assert.equal(await head.text(), '')
    for (const origin of [
      'null',
      'https://untrusted.test',
      'https://www.stmharry.io.evil.test',
      'http://127.0.0.1:1',
    ]) {
      const no = await get(path, origin)
      assert.equal(no.status, 403)
      assert.equal(no.headers.get('access-control-allow-origin'), null)
    }
    for (const method of ['DELETE', 'POST', 'PATCH', 'PUT'])
      assert.equal((await get(path, base, method)).status, 405)
  }
  for (const path of [
    '/history?id=',
    '/history?id=1234',
    '/history?id=' + 'a'.repeat(32) + '&id=else',
    '/history?name=abc',
    '/leaderboard?all=1',
  ])
    assert.equal((await get(path)).status, 400)
  assert.equal((await get('/history?id=' + '3'.repeat(32))).status, 404)
  assert.equal((await get('/matches.json')).status, 404)
})

for (const mode of ['duel', 'classic'] as const)
  test(
    mode +
      ' archives a real room without a TV, retains both rematches across a host restart and isolates secrets',
    async (t) => {
      const dir = await mkdtemp(join(tmpdir(), 'milky-reports-'))
      t.after(() => rm(dir, { recursive: true, force: true }))
      const file = join(dir, 'private', 'matches.json')
      const host = await run(t, file)
      const p = await host.player(mode)
      assert.deepEqual(await (await host.get('/history')).json(), { matches: [] })
      for (const round of [1, 2]) {
        if (round === 2) {
          p.send({ type: 'rematch' })
          await wait(70)
        }
        await p.start()
        assert.equal(host.history.matches.length, round - 1)
        await p.end()
        const list = await (await host.get('/history', pages)).json()
        assert(isHistoryList(list))
        assert.equal(list.matches.length, round)
        assert.equal(list.matches[0].mode, mode)
        const reply = await host.get('/history?id=' + list.matches[0].id, pages)
        assert.equal(reply.status, 200)
        const raw = await reply.text()
        const match = JSON.parse(raw)
        assert(isSavedMatch(match))
        assert.equal(match.players.length, mode === 'duel' ? 2 : 10)
        assert.equal(match.players.filter((u) => u.human).length, 1)
        assert.equal(match.players[0].name, pick.name)
        assert(match.moments.some((m) => m.first && m.kind === 'kill'))
        assert.equal(match.moments.at(-1)?.kind, 'end')
        assert.equal(match.kills.blue, 1)
        const board = await (await host.get('/leaderboard', pages)).json()
        assert(isPartyBoard(board))
        assert.equal(board.games, round)
        assert.equal(board.players.length, 1)
        assert.equal(board.players[0].wins, round)
        assert.equal(board.players[0].kills, round)
        assert.equal(board.players[0].mvps, mode === 'duel' ? 0 : round)
        if (mode === 'duel') {
          assert.deepEqual(match.players.map((p) => p.medal), ['', ''])
          assert.equal(list.matches[0].duelWinner?.name, pick.name)
        } else {
          assert.equal(list.matches[0].mvp?.name, pick.name)
          assert.ok(list.matches[0].svp)
        }
        const text = JSON.stringify([list, board, match])
        assert(!text.includes(p.initial.token!))
        assert(!text.includes(p.initial.key))
        assert.doesNotMatch(
          text,
          /"(code|key|frame|boost|build|runes|session|units|members|state|recap|position|spell|loadout|skin|token|socket|room|calls)":/i,
        )
      }
      assert.notEqual(host.history.matches[0].id, host.history.matches[1].id)
      const archived = host.history.matches
      p.socket.close()
      await host.close()
      const disk = JSON.parse(await readFile(file, 'utf8'))
      assert.deepEqual(disk.matches, archived)
      const restarted = await run(t, file)
      assert.deepEqual(restarted.history.matches, archived)
      assert.deepEqual(await (await restarted.get('/history?id=' + archived[1].id)).json(), archived[1])
      await restarted.close()
    },
  )

test('abandoning a match produces no records and host storage failure cannot break a real win', async (t) => {
  const host = await run(t)
  const a = await host.player('duel')
  await a.start()
  a.send({ type: 'leave' })
  await wait(135)
  assert.equal(host.history.matches.length, 0)
  const logs = t.mock.method(console, 'warn', () => {})
  host.history.add = () => {
    throw Error('storage full')
  }
  const b = await host.player('classic')
  await b.start()
  await b.end()
  assert.equal(logs.mock.callCount(), 1)
  assert.equal(host.history.matches.length, 0)
  b.send({ type: 'rematch' })
  await wait(70)
  await b.start()
  b.socket.close()
  a.socket.close()
})

test('a bot covering an original human seat is included without giving the other bots a player record', () => {
  const completed: number[][] = []
  let game!: Game
  let code = ''
  const rooms = new Rooms(
    (options) => (game = new Game(options)),
    (_f, _t, ids) => completed.push([...ids]),
  )
  const peer = () => ({
    buffered: () => 0,
    close: () => {},
    send: (raw: string | Uint8Array) => {
      const msg = decodeReply(raw)
      if (msg.type === 'room') code = msg.room.code
    },
  })
  const host = peer(),
    guest = peer()
  rooms.handle(host, { type: 'create', mode: 'classic', pick }, 0)
  rooms.handle(guest, { type: 'join', code, pick: { ...pick, team: 1, hero: 'cat', name: 'Cat' } }, 0)
  rooms.handle(guest, { type: 'ready', ready: true }, 0)
  rooms.handle(host, { type: 'start' }, 0)
  rooms.disconnect(guest, 1, true)
  const [a, b] = game.world.roster
  assert(b.bot)
  const step = game.step.bind(game)
  game.step = () => {
    step()
    game.down(
      game.world.units.find((u) => u.kind === 'crystal' && u.team === 1)!,
      a,
    )
  }
  rooms.update(51)
  rooms.update(3000)
  assert.deepEqual(completed, [[a.id, b.id]])
})
