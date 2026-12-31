import assert from 'node:assert/strict'
import test from 'node:test'
import { prefix, stagingInventory } from '../../scripts/cf-project.mjs'

test('cf scripts search selects a rolling update only for the complete service graph', () => {
  const scripts = ['lobby', 'rooms-a', 'rooms-b', 'edge'].map((unit, i) => ({
    id: String(i),
    script_name: prefix + unit,
  }))
  assert.deepEqual(stagingInventory(scripts), { bootstrap: false, hasLobby: true })
  assert.deepEqual(stagingInventory([]), { bootstrap: true, hasLobby: false })
  assert.deepEqual(stagingInventory(scripts.slice(0, 1)), { bootstrap: true, hasLobby: true })
  assert.throws(() => stagingInventory(scripts.slice(1)), /Incomplete existing/)
  assert.throws(() => stagingInventory([{ name: prefix + 'edge' }]), /inventory/)
  assert.throws(() => stagingInventory(Array(100).fill(scripts[0])), /inventory/)
})
