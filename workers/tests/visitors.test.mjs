import assert from 'node:assert/strict'
import test from 'node:test'
import { ipKey, isLocationHint, locationHint, majorityHint } from '../visitors.ts'

test('IPv6 keys preserve exactly the first 64 bits across spelling and interface changes', () => {
  for (const [address, key] of [
    ['2001:0DB8:0000:00aB:ffff:0123:4567:89ab', '2001:db8:0:ab::/64'],
    ['2001:db8:0:ab::1', '2001:db8:0:ab::/64'],
    ['2001:db8:0:ab::', '2001:db8:0:ab::/64'],
    ['2001:db8::1', '2001:db8::/64'],
    ['2001::4:5:6:7:8', '2001:0:0:4::/64'],
    ['::4:5:6:7:8', '0:0:0:4::/64'],
    ['::1', '::/64'],
    ['::', '::/64'],
    ['2001:db8:1:2:3:4:192.0.2.1', '2001:db8:1:2::/64'],
    ['2001::4:5:192.0.2.1', '2001::/64'],
    ['2001::4:5:6:192.0.2.1', '2001:0:0:4::/64'],
    ['64:ff9b::192.0.2.1', '64:ff9b::/64'],
  ]) {
    assert.equal(ipKey(address), key, address)
    assert.equal(ipKey(key), key)
  }
  assert.notEqual(ipKey('2001:db8:1:2::1'), ipKey('2001:db8:1:3::1'))
})

test('native and mapped IPv4 share per-address keys and malformed input falls back to local', () => {
  for (const ip of ['192.0.2.1', '::ffff:192.0.2.1', '0:0:0:0:0:FFFF:C000:0201'])
    assert.equal(ipKey(ip), '192.0.2.1')
  assert.equal(ipKey(' 192.0.2.2 '), '192.0.2.2')
  for (const ip of [
    'local', '', 'unknown', '192.0.2.256', '192.0.2.1/64', '192.0.2.1, 192.0.2.2',
    'fe80::1%eth0', '1::2::3', '1:2:3', '1:2:3:4:5:6:7:8:9', '::ffff:999.0.0.1', '2001:db8::/48',
  ]) assert.equal(ipKey(ip), 'local', ip)
})

test('US and Canada use region codes when available and default east', () => {
  for (const [country, west, east] of [['US', 'CA', 'NY'], ['CA', 'BC', 'ON']]) {
    assert.equal(locationHint({ continent: 'NA', country, regionCode: west }), 'wnam')
    assert.equal(locationHint({ country, regionCode: east }), 'enam')
    assert.equal(locationHint({ country }), 'enam')
  }
  assert.equal(locationHint({ country: 'us', regionCode: 'wa' }), 'wnam')
  assert.equal(locationHint({ country: 'FR', regionCode: 'CA' }), 'weur')
})

test('country hints refine continent defaults and also work without a continent', () => {
  for (const [country, continent, expected] of [
    ['TW', 'AS', 'apac'], ['AU', 'OC', 'oc'], ['NZ', 'OC', 'oc'], ['FJ', 'OC', 'oc'],
    ['AE', 'AS', 'me'], ['SA', 'AS', 'me'], ['IL', 'AS', 'me'], ['TR', 'EU', 'me'],
    ['PL', 'EU', 'eeur'], ['UA', 'EU', 'eeur'], ['DE', 'EU', 'weur'],
    ['BR', 'SA', 'sam'], ['ZA', 'AF', 'afr'], ['MX', 'NA', 'wnam'],
  ]) {
    assert.equal(locationHint({ continent, country }), expected, country)
    assert.equal(locationHint({ country }), expected, country)
  }
  for (const [continent, expected] of Object.entries({ NA: 'enam', EU: 'weur', AS: 'apac', OC: 'oc', SA: 'sam', AF: 'afr' }))
    assert.equal(locationHint({ continent }), expected)
  for (const cf of [undefined, {}, { country: 'T1' }, { country: 'XX', continent: 'ZZ' }, { continent: 'AN' }])
    assert.equal(locationHint(cf), undefined)
})

test('only the nine supported location hints are accepted', () => {
  for (const value of ['wnam', 'enam', 'weur', 'eeur', 'apac', 'oc', 'sam', 'afr', 'me'])
    assert.equal(isLocationHint(value), true)
  for (const value of [undefined, null, 0, {}, ['oc'], 'OC', 'apac-ne', '', '__proto__', 'constructor'])
    assert.equal(isLocationHint(value), false)
})

test('plurality ignores missing and unknown votes and breaks ties independent of seat order', () => {
  assert.equal(majorityHint([]), undefined)
  assert.equal(majorityHint([undefined, 'unknown']), undefined)
  assert.equal(majorityHint([undefined, 'oc', undefined]), 'oc')
  assert.equal(majorityHint(['enam', 'sam', 'oc', 'sam', 'apac']), 'sam')
  const tied = ['wnam', 'wnam', undefined, 'afr', 'eeur', 'eeur']
  assert.equal(majorityHint(tied), 'eeur')
  assert.equal(majorityHint(tied.toReversed()), 'eeur')
})
