import { accountHost, accountOrigins } from '../../src/account-types.ts'
import { check, session } from './player.mjs'

const modes = ['classic', 'aram', 'duel']
const actor = (peer, id = peer.id) => peer.frame.roster.find((u) => u.id === id)

async function hook(fn, code, label) {
  let timer
  try {
    await Promise.race([
      fn(code),
      new Promise((_, reject) => {
        timer = setTimeout(reject, 600000)
      }),
    ])
  } catch {
    throw new Error(label + ' failed or timed out')
  } finally {
    clearTimeout(timer)
  }
}

async function play(origin, mode, flip, verifyNew) {
  const { connect, until, health, close } = session(origin, mode)
  async function create(role) {
    const peer = await connect(role)
    peer.send('create', {
      mode,
      pick: {
        team: 0,
        lane: 'mid',
        hero: 'frog',
        name: 'Blue',
        spell: 'flash',
        build: ['axe'],
        runes: ['force'],
      },
    })
    await until(() => peer.token, role + ' allocation')
    return peer
  }
  try {
    const host = await create('host')
    const { code } = host
    const [guest, tv] = await Promise.all([connect('guest', code), connect('TV', code)])
    tv.subscribed = true
    tv.send('spectate', { code, delay: 10 })
    guest.send('join', {
      code,
      pick: {
        team: 1,
        lane: mode === 'duel' ? 'mid' : 'roam',
        hero: 'egg',
        name: 'Red',
        spell: 'heal',
      },
    })
    await until(() => guest.token && [host, guest, tv].every((p) => p.room?.members.length === 2), 'join')
    check(
      host.room.members[0].build?.includes('axe') &&
        [guest, tv].every((p) => !p.room.members[0].build && !p.room.members[0].runes),
      'loadout privacy',
    )
    async function ready() {
      guest.send('ready', { ready: true })
      await until(() => host.room.members[1].ready, 'guest readiness')
    }
    await ready()
    if (mode === 'aram') {
      host.send('start')
      await until(() => host.room.aram && guest.room.aram, 'ARAM deal')
      check(guest.room.members[0].concealed, 'ARAM hand exposed')
      await ready()
    }
    const start = performance.now()
    host.send('start')
    await until(() => host.frame && guest.frame, 'opening frames')
    for (const [self, rival] of [
      [host, guest],
      [guest, host],
    ]) {
      check(actor(self)?.x >= 0 && self.frame.units.some((u) => u.id === self.id), 'missing own actor')
      check(actor(self, rival.id)?.x === -1 && !self.frame.units.some((u) => u.id === rival.id), 'fog leak')
    }
    const seq = host.ack + 1
    host.send('input', { seq, input: { action: { type: 'buy', item: 'knife' } } })
    await until(() => host.ack === seq && actor(host).items.includes('knife'), 'confirmed purchase')
    const bought = host.frame.tick
    await guest.close(true)
    await until(() => !host.room.members[1].connected, 'guest disconnect')
    const resumed = await connect('resumed guest', code)
    resumed.send('resume', { code, token: guest.token })
    await until(() => resumed.frame && host.room.members[1].connected, 'seat recovery')
    check(resumed.key === guest.key && resumed.id === guest.id && !actor(resumed).bot, 'wrong resumed seat')
    await until(() => tv.granted, 'spectator speech grant')
    await until(
      () => tv.frame?.tick >= bought && actor(tv, host.id)?.items.includes('knife'),
      'TV purchase replay',
      16000,
    )
    const delayMs = Math.round(tv.first - start)
    const lagTicks = host.frame.tick - tv.frame.tick
    check(delayMs >= 9900 && lagTicks >= 194 && lagTicks <= 210, 'incorrect TV delay')
    check(
      tv.frame.roster.every((u) => u.x >= 0),
      'incomplete spectator view',
    )
    const peers = [host, resumed, tv]
    async function advancing() {
      const ticks = peers.map((p) => p.frame.tick)
      for (const p of [host, resumed]) p.send('ping', { nonce: ++p.nonce })
      await until(
        () => peers.every((p, i) => p.frame.tick > ticks[i] && (p === tv || p.pong === p.nonce)),
        'continued play and pongs',
      )
    }
    host.nonce = resumed.nonce = 0
    await advancing()
    const before = peers.map((p) => p.frame.tick)
    if (flip) {
      const started = performance.now()
      await hook(flip, code, 'slot flip')
      if (performance.now() - started >= 1000) {
        check(
          peers.every((p, i) => p.frame.tick > before[i]),
          'play stopped during flip',
        )
      }
      health()
      await advancing()
      const other = await create('second host')
      check(other.code !== code, 'duplicate allocation')
      if (verifyNew) await hook(verifyNew, other.code, 'allocation verification')
      await other.close()
      await advancing()
    }
    return {
      mode,
      delayMs,
      lagTicks,
      flipped: !!flip,
      verifiedNew: !!(flip && verifyNew),
      advancedTicks: peers.map((p, i) => p.frame.tick - before[i]),
      maxGapMs: Math.max(...peers.map((p) => p.maxGapMs)),
    }
  } finally {
    await close()
  }
}

// Import from Node with --import tsx. Nothing connects on import.
export function scenarioOrigin(origin = accountHost) {
  let site
  try {
    site = new URL(origin)
  } catch {
    throw new Error('Invalid scenario origin')
  }
  check(
    !site.username &&
      !site.password &&
      site.href === site.origin + '/' &&
      ((['localhost', '127.0.0.1', '[::1]'].includes(site.hostname) && /^https?:$/.test(site.protocol)) ||
        accountOrigins.includes(site.origin)),
    'Expected loopback, production or staging origin',
  )
  return site.origin
}

export async function runRooms(origin, options = {}) {
  const target = scenarioOrigin(origin)
  const selected = options.modes ?? modes
  check(selected.length && selected.every((m) => modes.includes(m)), 'Invalid modes')
  const results = []
  for (const mode of selected) {
    results.push(await play(target, mode, results.length ? undefined : options.flip, options.verifyNew))
  }
  return { protocol: 19, results }
}
