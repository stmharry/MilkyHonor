import assert from 'node:assert/strict'
import test from 'node:test'
import { mergeSaves, rebaseSave } from '../src/meta/merge.ts'
import {
  decode,
  defaults,
  maxHistory,
  Profile,
  SAVE_KEY,
  type Match,
  type Save,
} from '../src/meta/profile.ts'
import type { Frame } from '../src/sim/types.ts'

function storage() {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, raw: string) => {
      data.set(key, raw)
    },
  }
}

const fresh = (): Save => ({ ...new Profile(storage()).save })
const match = (at: number): Match => ({
  at,
  hero: 'frog',
  mode: 'classic',
  ranked: false,
  won: true,
  seconds: 123,
  kills: 3,
  deaths: 0,
  assists: 1,
  medal: 'MVP',
  delta: 0,
  protected: false,
  reward: 100,
})

test('first upload copies all progress and merges choose a single balance and rank pair', () => {
  const local = { ...fresh(), stars: 3, protection: 100, coins: 700, history: [match(1)] }
  local.heroes.dog = defaults('dog')
  const upload = mergeSaves(local, null)
  assert.deepEqual(upload, local)
  upload.history[0].kills++
  upload.heroes.dog!.build.reverse()
  upload.owned.push('mint')
  assert.deepEqual(local.history, [match(1)])
  assert.deepEqual(local.heroes.dog, defaults('dog'))
  assert.deepEqual(local.owned, ['classic'])

  const cloud = { ...fresh(), stars: 4, protection: 0, coins: 500 }
  for (const [a, b] of [
    [local, cloud],
    [cloud, local],
  ]) {
    const merged = mergeSaves(a, b)
    assert.deepEqual([merged.stars, merged.protection, merged.coins], [4, 0, 700])
    assert.equal(mergeSaves({ ...a, stars: 4 }, { ...b, stars: 4 }).protection, 100)
  }
})

test('merge preserves independent hero fields, preferring local customizations on ties', () => {
  const local = fresh()
  const cloud = fresh()
  local.owned.push('crown', 'shades', 'peach')
  cloud.owned.push('mint', 'shades', 'exam', 'wings')
  const build = defaults('frog').build.reverse()
  local.heroes.frog = { ...defaults('frog'), build, head: 'crown', face: 'shades' }
  cloud.heroes.frog = {
    ...defaults('frog'),
    build: [...build.slice(1), build[0]],
    runes: ['speed', 'speed', 'speed'],
    preset: 2,
    skin: 'mint',
    head: 'exam',
    back: 'wings',
  }
  local.heroes.dog = { ...defaults('dog'), skin: 'peach', preset: 1, runes: ['guard', 'guard', 'guard'] }
  cloud.heroes.dog = {
    ...defaults('dog'),
    skin: 'mint',
    preset: 3,
    runes: ['magic', 'magic', 'magic'],
    build: defaults('dog').build.reverse(),
  }
  local.heroes.egg = defaults('egg')
  cloud.heroes.soy = defaults('soy')
  const before = structuredClone([local, cloud])
  const merged = mergeSaves(local, cloud)
  assert.deepEqual(merged.owned, ['classic', 'crown', 'shades', 'peach', 'mint', 'exam', 'wings'])
  assert.deepEqual(merged.heroes.frog, { ...cloud.heroes.frog, build, head: 'crown', face: 'shades' })
  assert.deepEqual(merged.heroes.dog, { ...local.heroes.dog, build: cloud.heroes.dog.build })
  assert.deepEqual(merged.heroes.egg, local.heroes.egg)
  assert.deepEqual(merged.heroes.soy, cloud.heroes.soy)
  assert.deepEqual(decode(JSON.stringify(merged)), merged)
  assert.deepEqual(mergeSaves(merged, cloud), merged)
  merged.heroes.frog!.runes[0] = 'health'
  merged.heroes.frog!.build.reverse()
  merged.heroes.soy!.build.reverse()
  assert.deepEqual([local, cloud], before)
})

test('a default preset on one device does not deactivate a personal build on the other', () => {
  const a = fresh()
  const b = fresh()
  a.heroes.frog = { ...defaults('frog'), preset: 0 }
  b.heroes.frog = { ...defaults('frog'), build: defaults('frog').build.reverse() }
  assert.deepEqual(mergeSaves(a, b).heroes.frog, b.heroes.frog)
  assert.deepEqual(mergeSaves(b, a).heroes.frog, b.heroes.frog)
})

test('merging v1 builds with newer looks fills independent slots and keeps local recall choices', () => {
  const local = fresh()
  const cloud = fresh()
  local.owned.push('starGate', 'exam')
  cloud.owned.push('starCourier', 'neonVortex', 'firstLight')
  const build = defaults('dog').build.reverse()
  const gear = { ...defaults('dog'), build, head: 'exam' } as const
  const look = { skin: 'firstLight', signature: 'starCourier', recall: 'neonVortex' } as const
  cloud.heroes.dog = { ...defaults('dog'), ...look }
  for (const recall of [undefined, 'classic', 'starGate'] as const) {
    local.heroes.dog = { ...gear, ...(recall && { recall }) }
    const before = structuredClone([local, cloud])
    const merged = mergeSaves(local, cloud)
    assert.deepEqual(merged.heroes.dog, {
      ...gear,
      ...look,
      recall: recall === 'starGate' ? recall : look.recall,
    })
    assert.deepEqual(decode(JSON.stringify(merged)), merged)
    assert.deepEqual(mergeSaves(merged, cloud), merged)
    assert.deepEqual([local, cloud], before)
  }
})

test('rebasing clears removed slots without losing a concurrent build, preset or grant', () => {
  const base = fresh()
  base.owned.push('pondSovereign', 'starGate', 'exam')
  base.heroes.frog = { ...defaults('frog'), signature: 'pondSovereign', recall: 'starGate', head: 'exam' }
  const local = structuredClone(base)
  local.heroes.frog = { ...defaults('frog'), runes: ['haste', 'guard', 'guard'] }
  const cloud = structuredClone(base)
  cloud.owned.push('silverMist', 'seasonGlory')
  const build = defaults('frog').build.reverse()
  cloud.heroes.frog = { ...base.heroes.frog, skin: 'silverMist', recall: 'seasonGlory', preset: 2, build }
  const before = structuredClone([local, base, cloud])
  const merged = rebaseSave(local, base, cloud)
  assert.deepEqual(merged, {
    ...cloud,
    heroes: { frog: { ...local.heroes.frog, skin: 'silverMist', preset: 2, build } },
  })
  assert.deepEqual(decode(JSON.stringify(merged)), merged)
  assert.deepEqual(rebaseSave(local, base, merged), merged)
  assert.deepEqual([local, base, cloud], before)
})

test('rebase treats omitted and classic recall alike and ignores edits outside the cloud inventory', () => {
  const base = fresh()
  base.heroes.mai = defaults('mai')
  const cloud = structuredClone(base)
  cloud.owned.push('neonVortex')
  cloud.heroes.mai = { ...defaults('mai'), recall: 'neonVortex' }
  const local = structuredClone(base)
  local.owned.push('frostByte', 'seasonGlory')
  local.heroes.mai = { ...defaults('mai'), signature: 'frostByte', preset: 1, recall: 'classic' }
  const expected = { ...cloud, heroes: { mai: { ...cloud.heroes.mai, preset: 1 } } }
  assert.deepEqual(rebaseSave(local, base, cloud), expected)
  local.heroes.mai.recall = 'seasonGlory'
  assert.deepEqual(rebaseSave(local, base, cloud), expected)
  cloud.owned.push('frostByte', 'seasonGlory')
  assert.deepEqual(rebaseSave(local, base, cloud).heroes.mai, local.heroes.mai)
})

test('history uses the full match key, keeps the local result, sorts ties and caps after deduplication', () => {
  const a = fresh()
  const b = fresh()
  a.history = [match(1), match(50), { ...match(50), mode: 'duel' }]
  b.history = [
    { ...match(50), kills: 9 },
    { ...match(50), hero: 'dog' },
    ...Array.from({ length: maxHistory - 2 }, (_, i) => match(i + 2)),
  ]
  const merged = mergeSaves(a, b)
  assert.deepEqual(merged.history.slice(0, 3), [b.history[1], a.history[1], a.history[2]])
  assert.deepEqual(merged.history.slice(3), b.history.slice(3).reverse())
  assert.equal(merged.history.length, maxHistory)
  assert.deepEqual(decode(JSON.stringify(merged)), merged)
  merged.history[0].kills++
  assert.equal(b.history[1].kills, 3)
})

test('invalid cloud saves and cache seeds never replace live or stored data', () => {
  const store = storage()
  const p = new Profile(store)
  assert.ok(p.choosePreset('dog', 2))
  const before = p.encode()
  let calls = 0
  p.subscribe(() => calls++)
  for (const patch of [
    { accountId: 'invalid' },
    { coins: -1 },
    { owned: ['classic', 'classic'] },
    { heroes: { frog: { ...defaults('frog'), head: 'crown' } } },
    { heroes: { frog: { ...defaults('frog'), token: 'invalid' } } },
    { history: [{ ...match(1), extra: 1 }] },
    { history: [match(1), { ...match(2), reward: 123 }] },
    { history: Array(maxHistory + 1).fill(match(1)) },
  ]) {
    const invalid = { ...p.save, ...patch } as Save
    assert.equal(p.acceptCloud(invalid), false)
    assert.equal(p.switchCache('new', invalid), false)
    assert.equal(p.encode(), before)
    assert.deepEqual([...store.data], [[SAVE_KEY, before]])
  }
  assert.equal(calls, 0)
  store.data.set('broken', '{')
  const corrupt = new Profile(store, 'broken')
  assert.equal(corrupt.acceptCloud(fresh()), false)
  assert.equal(store.getItem('broken'), '{')
})

test('cloud imports are silent and cannot replace a cache corrupted during a request', () => {
  const store = storage()
  const p = new Profile(store, 'account')
  p.subscribe(() => assert.fail('cloud echo'))
  const incoming = { ...fresh(), coins: 700 }
  assert.ok(p.acceptCloud(incoming))
  assert.deepEqual(new Profile(store, 'account').save, incoming)
  assert.equal(store.getItem(SAVE_KEY), null)
  store.data.set('account', '{')
  assert.equal(p.acceptCloud(fresh()), false)
  assert.deepEqual(p.save, incoming)
  assert.equal(store.getItem('account'), '{')
})

test('cache switches are silent, isolate guest and account writes, and fail atomically', () => {
  const store = storage()
  const p = new Profile(store)
  p.choosePreset('frog', 2)
  const guest = p.encode()
  const seed = structuredClone(p.save)
  let calls = 0
  p.subscribe(() => calls++)
  assert.ok(p.switchCache('first', seed))
  seed.heroes.frog!.preset = 3
  assert.equal(p.encode(), guest)
  assert.equal(store.getItem('first'), guest)
  assert.ok(p.choosePreset('frog', 1))
  const first = p.encode()
  assert.equal(store.getItem(SAVE_KEY), guest)
  assert.deepEqual(new Profile(store, 'first').save, p.save)
  assert.ok(p.switchCache('second'))
  assert.deepEqual(p.save, fresh())
  assert.ok(p.switchCache('first', fresh()))
  assert.equal(p.encode(), first)
  assert.ok(p.switchCache(SAVE_KEY))
  store.data.set('broken', '{')
  assert.equal(p.switchCache('broken', fresh()), false)
  assert.equal(p.encode(), guest)
  assert.equal(p.status, 'saved')
  assert.equal(calls, 1)
  p.choosePreset('frog', 3)
  assert.equal(store.getItem(SAVE_KEY), p.encode())
  assert.equal(store.getItem('first'), first)
  assert.equal(store.getItem('broken'), '{')
})

test('a corrupt guest key at logout never leaves account progress attached to guest play', () => {
  const store = storage()
  const p = new Profile(store)
  assert.ok(p.restore(JSON.stringify({ ...fresh(), coins: 190 })))
  assert.ok(p.switchCache('signed-in', { ...fresh(), coins: 6300 }))
  const saved = store.getItem('signed-in')
  store.setItem(SAVE_KEY, '{')
  assert.equal(p.resumeGuest(), false)
  assert.equal(p.save.coins, 190)
  assert.ok(p.choosePreset('frog', 2))
  assert.equal(store.getItem('signed-in'), saved)
  assert.equal(store.getItem(SAVE_KEY), '{')
})

test('listeners observe only local changes, including memory-only updates, and receipts survive cloud imports', () => {
  const p = new Profile({
    getItem: () => null,
    setItem: () => {
      throw Error('full')
    },
  })
  let calls = 0
  const unsubscribe = p.subscribe(() => calls++)
  assert.equal(calls, 0)
  assert.equal(p.switchCache('unwritable'), false)
  const { build, runes } = defaults('frog')
  for (let i = 0; i < 2; i++) assert.ok(p.prepare('frog', build, runes))
  for (let i = 0; i < 2; i++) assert.ok(p.prepareRunes('frog', ['magic', 'health', 'guard']))
  for (let i = 0; i < 2; i++) assert.ok(p.choosePreset('frog', 2))
  for (let i = 0; i < 2; i++) assert.ok(p.equip('frog', { head: 'exam' }))
  assert.equal(p.equip('dog', { skin: 'gold' }), false)
  assert.ok(p.restore(p.encode()))
  assert.equal(calls, 4)
  const frame = {
    winner: 0,
    mode: 'classic',
    time: 100,
    kills: [3, 0],
    roster: [
      {
        kind: 'hero',
        id: 1,
        hero: 'frog',
        team: 0,
        score: { kills: 3, deaths: 0, assists: 1, damage: 10, taken: 10, earned: 10, towers: 0 },
      },
    ],
  } as unknown as Frame
  const receipt = p.finish(frame, 1, true)
  assert.ok(receipt)
  const remote = { ...structuredClone(p.save), coins: 999 }
  assert.ok(p.acceptCloud(remote))
  remote.history.length = 0
  assert.equal(p.finish(frame, 1, true), receipt)
  assert.equal(p.save.history.length, 1)
  assert.equal(p.save.coins, 999)
  assert.equal(p.status, 'memory')
  assert.equal(calls, 5)
  unsubscribe()
  assert.ok(p.choosePreset('frog', 0))
  assert.equal(calls, 5)
})
