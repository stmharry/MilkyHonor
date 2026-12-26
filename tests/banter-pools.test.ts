import assert from 'node:assert/strict'
import test from 'node:test'
import * as banter from '../src/broadcast/banter.ts'
import { plainLine } from '../src/broadcast/voice-line.ts'
import type { Words } from '../src/sim/types.ts'

const { multiKills, family, camps, ...short } = banter
const recurring = [
  'exits',
  'solos',
  'towers',
  'waves',
  'firstBlood',
  'ambush',
  'jungle',
  'ultimates',
  'fights',
  'duels',
  'purchases',
  'escapes',
  'chases',
  'pressure',
  'scoreboard',
  'earnings',
] as const
const additions = [
  'aces',
  'shutdowns',
  'bossSteals',
  'tyrants',
  'overlords',
  'comebacks',
  'leadChanges',
  'victories',
  'welcomes',
  'campSteals',
  'sieges',
  'epics',
  'rallies',
] as const

test('short calls, multikill tiers and standalone stories have enough options', () => {
  assert.equal(multiKills.length, 4)
  for (const tier of multiKills) assert.ok(tier.length >= 10)
  for (const name of recurring) assert.ok(short[name].length >= 10, name)
  for (const name of additions) assert.ok(short[name].length >= 8 && short[name].length <= 12, name)
  assert.ok(family.length >= 24)
  assert.deepEqual(Object.keys(camps).sort(), ['blue', 'boar', 'red', 'sprite', 'wisp'])
})

function checkPool(name: string, pool: Words[]) {
  assert.ok(
    pool.some(([tw, , cn]) => tw !== cn),
    name,
  )
  for (const [index, locale] of ['tw', 'en', 'cn'].entries()) {
    const seen = new Set<string>()
    for (const row of pool) {
      assert.equal(row.length, 3)
      const text = row[index]
      const context = `${name} ${locale} — ${text}`
      assert.equal(plainLine(text), text, context)
      const normalized = text.normalize('NFKC')
      assert.doesNotMatch(normalized, /[;:【】〈〉《》]/u, context)
      // Ignore casing, spaces and punctuation when counting distinct jokes.
      const key = normalized.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
      assert.ok(!seen.has(key), context)
      seen.add(key)

      // Family stories stand alone. Short tails usually follow an event description.
      if (locale === 'en') {
        assert.match(text, /[A-Za-z]/, context)
        assert.doesNotMatch(text, /\p{Script=Han}/u, context)
        assert.ok(text.length <= (pool === family ? 80 : 52), context)
        assert.ok(text.split(' ').length <= (pool === family ? 16 : 10), context)
      } else {
        assert.match(text, /\p{Script=Han}/u, context)
        assert.ok([...text].length <= (pool === family ? 28 : 18), context)
      }
    }
  }
}

test('every locale has distinct, concise lines that pass voice validation unchanged', () => {
  for (const [name, pool] of Object.entries(short)) checkPool(name, pool)
  multiKills.forEach((tier, index) => checkPool(`multiKills ${index + 2}`, tier))
  checkPool('family', family)
  checkPool('camps', Object.values(camps))
})

test('each victory calls the crystal breaking and keeps the crushed ice cue', () => {
  for (const [tw, en, cn] of short.victories) {
    assert.match(tw, /水晶.*碎冰/)
    assert.match(en, /\bcrystal\b/i)
    assert.match(cn, /水晶.*碎冰/)
  }
})
