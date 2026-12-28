import assert from 'node:assert/strict'
import test from 'node:test'
import { Panels } from '../src/meta/panels.ts'
import { Profile, decode, MAX_BYTES, progress, tier, validBuild } from '../src/meta/profile.ts'
import { HERO_IDS, type Frame, type Team, type Unit, type Score } from '../src/sim/types.ts'

function memory(raw: string | null = null) {
  return {
    getItem: () => raw,
    setItem: (_key: string, value: string) => {
      raw = value
    },
  }
}
function player(id: number, team: Team, stats: Partial<Score> = {}): Unit {
  return {
    id,
    team,
    kind: 'hero',
    hero: HERO_IDS[id - 1],
    name: 'player ' + id,
    score: {
      kills: 0,
      deaths: 0,
      assists: 0,
      damage: 0,
      taken: 0,
      earned: 0,
      towers: 0,
      healed: 0,
      lastHits: 0,
      ...stats,
    },
  } as Unit
}
function end(winner: Team | null = 0): Frame {
  const roster = [
    player(1, 0, { kills: 1, deaths: 2, assists: 1, damage: 240.2, taken: 300, earned: 200, towers: 1 }),
    player(2, 1, { kills: 1, deaths: 1, damage: 480, taken: 120, earned: 400, towers: 2 }),
    player(3, 0),
    player(4, 1),
  ]
  return {
    mode: 'classic',
    time: 180.4,
    tick: 3608,
    winner,
    roster,
    kills: [4, 2],
    units: [],
  } as unknown as Frame
}

test('the scoreboard survives fog and medals and rewards are issued once', () => {
  const p = new Profile(memory())
  const before = p.encode()
  assert.equal(p.finish(end(null), 1, true), undefined)
  assert.equal(p.finish(end(), 7, true), undefined)
  assert.equal(p.encode(), before)
  const frame = end()
  const report = p.finish(frame, 1, true)!
  assert.equal(report, p.finish(frame, 1, true))
  assert.deepEqual(report.me.axes, [0.5, 1, 0.5, 0.5, 0.5, 1])
  assert.deepEqual(report.me.values, [240, 300, 50, 200, 1, 1])
  assert.deepEqual(
    report.players.map((p) => p.medal),
    ['MVP', 'SVP', '', ''],
  )
  assert.equal(p.save.history.length, 1)
  assert.equal(p.save.stars, 1)
  assert.equal(p.save.coins, 280)
  frame.roster[0].score.kills = 99
  assert.equal(report.me.score.kills, 1)
  const loss = p.finish(end(1), 1, false)!
  assert.equal(loss.me.medal, 'SVP')
  assert.equal(loss.match.reward, 50)
  assert.equal(p.save.stars, 1)
  assert.equal(p.save.protection, 75)
})

test('rank floors at zero, consumes one full shield and continues past King', () => {
  const p = new Profile(memory())
  assert.equal(p.finish(end(1), 1, true)!.match.delta, 0)
  p.finish(end(), 1, true)
  p.finish(end(), 1, true)
  assert.equal(p.save.protection, 100)
  assert.equal(p.finish(end(1), 1, true)!.match.protected, true)
  assert.equal(p.save.stars, 2)
  assert.equal(p.save.protection, 0)
  assert.equal(p.finish(end(1), 1, true)!.match.delta, -1)
  for (let i = 2; i <= 37; i++) {
    p.finish(end(), 1, true)
    assert.equal(tier(p.save.stars), Math.min(6, Math.floor(i / 5)))
  }
  assert.equal(progress(p.save.stars), 7)
  assert.equal(p.save.history.length, 20)
  assert.deepEqual(decode(p.encode()), p.save)
})

test('catalog builds are legal, custom slots are independent, and unlocks are shared', () => {
  const store = memory()
  const p = new Profile(store)
  for (const id of HERO_IDS) {
    const { build, runes } = p.loadout(id)
    assert.equal(runes.length, 3)
    assert.ok(validBuild(build), id)
  }
  const g = p.loadout('frog')
  g.build.reverse()
  assert.notDeepEqual(g.build, p.loadout('frog').build)
  assert.ok(p.prepare('frog', g.build, ['magic', 'magic', 'magic']))
  g.build.pop()
  assert.equal(p.loadout('frog').build.length, 6)
  assert.equal(p.prepare('frog', g.build, g.runes), false)
  assert.equal(p.equip('frog', { skin: 'mint', head: 'boba' }), false)
  assert.equal(p.save.coins, 180)
  assert.ok(p.equip('frog', { head: 'boba' }))
  assert.equal(p.loadout('dog').head, undefined)
  assert.ok(p.equip('dog', { head: 'boba' }))
  assert.equal(p.save.coins, 20)
  assert.ok(p.equip('dog', {}))
  assert.equal(p.loadout('dog').head, undefined)
  assert.equal(new Profile(store).loadout('frog').head, 'boba')
  assert.deepEqual(new Profile(store).loadout('frog').runes, ['magic', 'magic', 'magic'])
  assert.deepEqual(new Profile(store).save, p.save)
})

test('strict restore is atomic and rejects injected or inconsistent fields', () => {
  const p = new Profile(memory())
  assert.ok(p.equip('frog', { face: 'shades' }))
  p.finish(end(), 1, true)
  const initial = p.encode()
  const v = JSON.parse(initial)
  const gear = v.heroes.frog
  const invalid = [
    null,
    [],
    { ...v, version: 2 },
    { ...v, coins: -1 },
    { ...v, stars: 1.2 },
    { ...v, protection: 101 },
    { ...v, owned: ['classic'] },
    { ...v, owned: ['classic', 'shades', 'shades'] },
    { ...v, secret: 'oops' },
    { ...v, history: [{ ...v.history[0], medal: 'SVP' }] },
    { ...v, history: Array(21).fill(v.history[0]) },
    { ...v, heroes: { constructor: gear } },
    { ...v, heroes: { ['__proto__']: gear } },
    ...[
      { skin: 'mint' },
      { runes: ['magic'] },
      { runes: ['magic', 'guard', 'fly'] },
      { fake: true },
      ...['grip', 'empty', 'constructor', '__proto__', 'stasis'].map((id) => ({
        build: [...gear.build.slice(0, 5), id],
      })),
    ].map((patch) => ({ ...v, heroes: { frog: { ...gear, ...patch } } })),
  ]
  for (const raw of [
    '{',
    initial + ' '.repeat(MAX_BYTES),
    ...invalid.map((value) => JSON.stringify(value)),
  ]) {
    assert.equal(p.restore(raw), false, raw)
    assert.equal(p.encode(), initial)
  }
  const other = new Profile(memory())
  assert.equal(other.restore(initial), true)
  assert.equal(other.encode(), initial)
})

test('storage failures keep playable in-memory data, corrupt saves need explicit restore', () => {
  const denied = () => {
    throw new Error('Denied')
  }
  const p = new Profile({ getItem: denied, setItem: denied })
  p.finish(end(), 1, true)
  assert.equal(p.status, 'memory')
  assert.equal(p.save.stars, 1)
  const full = new Profile({ getItem: () => null, setItem: denied })
  full.finish(end(1), 1, true)
  assert.equal(full.status, 'memory')
  assert.equal(full.save.history.length, 1)
  const store = memory('broken')
  const corrupt = new Profile(store)
  corrupt.finish(end(), 1, true)
  assert.equal(corrupt.status, 'corrupt')
  assert.equal(store.getItem(), 'broken')
  assert.ok(corrupt.restore(p.encode()))
  assert.equal(corrupt.status, 'saved')
  assert.equal(store.getItem(), p.encode())
})

test('all three languages render every panel, including a safe team report and wardrobe preview', () => {
  // Supply only the dialog boundary. No engine, DOM implementation or network is needed to test markup.
  const dialog = {
    innerHTML: '',
    open: false,
    onclick: undefined as unknown as (event: unknown) => void,
    addEventListener() {},
    setAttribute() {},
    remove() {},
    querySelector() {
      return null
    },
    showModal() {
      this.open = true
    },
    close() {
      this.open = false
    },
  }
  const host = { append() {}, ownerDocument: { createElement: () => dialog } } as unknown as HTMLElement
  const click = (label: string, item?: string) => {
    const button = dialog.innerHTML.match(/<button\b[\s\S]*?<\/button>/g)?.find((html) =>
      item ? html.includes(`data-look-item="${item}"`) : html.includes('>' + label),
    )
    assert.ok(button && button.includes(label), label)
    const act = button.match(/data-act="(\d+)"/)?.[1]
    assert.ok(act, label)
    dialog.onclick({ target: { closest: () => ({ dataset: { act } }) } })
  }
  const p = new Profile(memory())
  const frame = end()
  frame.roster[1].name = '<script>alert(1)</script>'
  const result = p.finish(frame, 1, true)!
  for (const lang of ['tw', 'en', 'cn'] as const) {
    let preview = ''
    const expected = { tw: '勝利', en: 'Victory', cn: '胜利' }[lang]
    for (const tab of ['prep', 'rank', 'wardrobe', 'result'] as const) {
      const panel = new Panels(
        host,
        p,
        () => lang,
        () => '',
        (id, look) => {
          preview = id + ' ' + look.skin
        },
        tab,
        'frog',
        () => {},
        tab === 'result' ? result : undefined,
        () => {},
      )
      panel.mount()
      assert.ok(dialog.open)
      assert.doesNotMatch(dialog.innerHTML, /undefined|NaN|<script>/)
      if (tab === 'wardrobe') {
        assert.equal(preview, 'frog classic')
        click(lang === 'en' ? 'Mint' : '薄荷', 'mint')
        assert.equal(preview, 'frog mint')
        assert.equal(p.loadout('frog').skin, 'classic')
      }
      if (tab === 'prep') {
        assert.equal(dialog.innerHTML.match(/class="slot"/g)?.length, 6)
        click({ en: 'Arcana', tw: '銘文', cn: '铭文' }[lang])
        assert.equal(dialog.innerHTML.match(/class="rune"/g)?.length, 9)
      }
      if (tab === 'result') {
        assert.ok(dialog.innerHTML.includes(expected))
        assert.equal(dialog.innerHTML.match(/<tspan/g)?.length, 6)
        click({ tw: '全場', cn: '全场', en: 'Teams' }[lang])
        assert.match(dialog.innerHTML, /&lt;script&gt;/)
        assert.doesNotMatch(dialog.innerHTML, /<script>/)
        assert.match(dialog.innerHTML, /SVP/)
      }
      panel.dispose()
      assert.equal(dialog.open, false)
    }
  }
})

test('arena-specific plans follow duel defaults until the player explicitly changes equipment', () => {
  const p = new Profile(memory())
  const original = p.loadout('veil')
  assert.equal(original.build[0], 'juicer')
  assert.equal(p.loadout('veil', 'duel').build[0], 'axe')
  assert.equal(p.equip('veil', { face: 'shades' }), true)
  assert.equal(p.loadout('veil', 'duel').build[0], 'axe')
  assert.ok(p.prepare('veil', original.build, ['guard', 'guard', 'force']))
  assert.equal(p.loadout('veil', 'duel').build[0], 'axe')
  const build = p.loadout('veil', 'duel').build.reverse()
  assert.ok(p.prepare('veil', build, original.runes))
  assert.deepEqual(p.loadout('veil', 'duel').build, build)
  assert.deepEqual(p.loadout('veil').build, build)
  assert.equal(p.loadout('veil').face, 'shades')
})
