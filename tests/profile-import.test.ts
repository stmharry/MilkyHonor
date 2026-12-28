import assert from 'node:assert/strict'
import test from 'node:test'
import { decode, MAX_BYTES, Profile, SAVE_KEY } from '../src/meta/profile.ts'

function storage(raw: string | null = null) {
  return {
    getItem(key: string) {
      assert.equal(key, SAVE_KEY)
      return raw
    },
    setItem(key: string, value: string) {
      assert.equal(key, SAVE_KEY)
      raw = value
    },
  }
}

test('v1 backups preserve optional selections and write compact JSON', () => {
  const source = new Profile(storage())
  assert.ok(source.equip('frog', { skin: 'classic', accessory: 'frame' }))
  assert.ok(source.choosePreset('frog', 1))
  const store = storage()
  const profile = new Profile(store)
  assert.ok(profile.restore(JSON.stringify(source.save, null, 2)))
  assert.equal(store.getItem(SAVE_KEY), source.encode())
  assert.deepEqual(new Profile(store).save, source.save)
  assert.ok(profile.restore(new Profile(storage()).encode()))
})

test('UTF-8 size is checked before parsing, including storage and restore', (t) => {
  const raw = new Profile(storage()).encode()
  assert.ok(decode(raw.padEnd(MAX_BYTES)))
  // The v1 schema has only ASCII values. Observe parsing separately from validation.
  const json = JSON.stringify('界😀')
  const boundary = json.padEnd(json.length + MAX_BYTES - Buffer.byteLength(json))
  const parse = t.mock.method(JSON, 'parse')
  assert.equal(decode(boundary), undefined)
  assert.equal(parse.mock.callCount(), 1)
  const oversized = boundary + ' '
  const store = storage(oversized)
  const profile = new Profile(store)
  assert.equal(profile.status, 'corrupt')
  assert.equal(profile.restore(oversized), false)
  assert.equal(parse.mock.callCount(), 1)
  assert.equal(profile.encode(), raw)
  assert.equal(store.getItem(SAVE_KEY), oversized)
})

test('only declared fields, roster keys and equipment values are accepted', () => {
  const profile = new Profile(storage())
  assert.ok(profile.choosePreset('frog', 0))
  const save = profile.save
  const gear = save.heroes.frog!
  for (const key of ['constructor', 'prototype', '__proto__', 'toString', 'unknown']) {
    for (const candidate of [
      { ...save, [key]: true },
      { ...save, heroes: { [key]: gear } },
      { ...save, heroes: { frog: { ...gear, [key]: true } } },
      { ...save, heroes: { frog: { ...gear, skin: key } }, owned: ['classic', key] },
      { ...save, heroes: { frog: { ...gear, build: [key, ...gear.build.slice(1)] } } },
    ]) assert.equal(decode(JSON.stringify(candidate)), undefined)
  }
  assert.equal(decode(JSON.stringify({ ...save, version: 2 })), undefined)
})
