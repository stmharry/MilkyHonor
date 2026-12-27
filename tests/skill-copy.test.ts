import assert from 'node:assert/strict'
import test from 'node:test'
import { heroes } from '../src/sim/heroes.ts'
import { HERO_IDS } from '../src/sim/types.ts'
import { plainLine } from '../src/broadcast/voice-line.ts'

for (const [i, locale] of ['tw', 'en', 'cn'].entries()) {
  test(locale + ' has 72 unambiguous ability names and consistent skill references', () => {
    const names = new Set<string>()
    for (const id of HERO_IDS) {
      const hero = heroes[id]
      for (const skill of [hero.passive, ...hero.skills]) {
        const name = skill.name[i]
        assert.equal(plainLine(name), name)
        assert.match(name, i === 1 ? /[a-z]/i : /\p{Script=Han}/u)
        assert.doesNotMatch(name, /[<>]/)
        assert(!names.has(name), id + ' repeated ' + name)
        names.add(name)
      }
    }
    assert.equal(names.size, 72)
    const { sigma, veil, tea, little, trickster } = heroes
    assert(sigma.passive.desc[i].includes(['第二招', 'second skill', '二技能'][i]))
    for (const [from, to] of [
      [veil.skills[2], veil.skills[0]],
      [tea.passive, tea.skills[1]],
      [little.skills[1], little.skills[0]],
      [trickster.passive, trickster.skills[0]],
    ]) assert(from.desc[i].includes(to.name[i]), from.desc[i])
  })
}
