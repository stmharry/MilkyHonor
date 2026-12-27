import assert from 'node:assert/strict'
import test from 'node:test'
import type { GameEvent } from '../src/sim/types.ts'
import { unit } from '../src/sim/units.ts'
import { announcements, bindBounty } from '../src/ui/hud/events.ts'

test('public roster bonuses update in place, clear on death and follow a TV rewind', () => {
  const u = unit(1, 'hero', 1, { x: -1, z: -1 })
  const value = { textContent: '' }
  const badge = {
    hidden: true,
    dataset: { bounty: '' },
    querySelector: () => value,
    setAttribute() {},
  }
  const attributes = new Map<string, string>()
  const button = {
    tagName: 'BUTTON',
    querySelector: () => badge,
    setAttribute: (key: string, text: string) => attributes.set(key, text),
    removeAttribute: (key: string) => attributes.delete(key),
  } as unknown as HTMLElement
  const update = bindBounty(button, 'en')
  function check(streak: number, bonus: number) {
    u.state.streak = streak
    update(u)
    assert.equal(badge.hidden, !bonus)
    assert.equal(badge.dataset.bounty, bonus ? String(bonus) : '')
    assert.equal(value.textContent, bonus ? '+' + bonus : '')
    assert.equal(attributes.get('aria-description'), bonus ? 'Shutdown bounty +' + bonus : undefined)
  }
  check(2, 0)
  check(3, 120)
  check(4, 160)
  check(5, 200)
  check(9, 200)
  u.hp = 0
  check(9, 0)
  u.hp = u.stats.hp
  check(4, 160)
  check(0, 0)
})

test('the final banner uses the claimed bonus even alongside a combo and team wipe', () => {
  const e: GameEvent = { id: 1, type: 'kill', time: 90, team: 0, source: 1, target: 2, x: -1, z: -1 }
  const calls = announcements({ ...e, multi: 2, ace: true, streak: 7, shutdown: 4, bounty: 160 })
  assert.deepEqual(
    calls.map(([title]) => title[1]),
    ['Double kill', 'Peerless', 'Team wipe', 'Shutdown +160'],
  )
  assert.deepEqual(calls.at(-1)![0], ['終結賞金 +160', 'Shutdown +160', '终结赏金 +160'])
  assert.deepEqual(announcements({ ...e, shutdown: 4 }), [])
  assert.deepEqual(announcements({ ...e, bounty: 0 }), [])
  assert.deepEqual(announcements({ ...e, type: 'hit', bounty: 120 }), [])
})
