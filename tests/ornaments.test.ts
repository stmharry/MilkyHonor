import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { dress, hatSocket } from '../src/art/cosmetics.ts'
import { makeActor } from '../src/art/index.ts'
import { HERO_IDS, SLOT_ITEMS } from '../src/sim/types.ts'

test('each ARAM socket sits on the actual fitted crest in the animated bone’s space', () => {
  for (const hero of HERO_IDS) {
    const actor = makeActor(hero)
    const body = actor.root.getObjectByProperty('isSkinnedMesh', true) as T.SkinnedMesh
    for (const item of SLOT_ITEMS.head) {
      const piece = dress(body, hero, item)
      const socket = hatSocket(actor.root, hero, item)
      assert.equal(socket.parent, piece.parent, hero + ' ' + item)
      assert.equal(socket.position.x, piece.position.x)
      assert.equal(socket.position.z, piece.position.z)
      // Detach without changing the local transform, then measure precisely
      // in the pivot's coordinates, including the tilted paper hat.
      piece.removeFromParent()
      const top = new T.Box3().setFromObject(piece, true).max.y
      assert(Math.abs(top - socket.position.y) < 1e-5, hero + ' ' + item)
      socket.removeFromParent()
      piece.material.dispose()
    }
    actor.dispose()
  }
})

test('metal, cloth and luminous cape piping survive the single-material accessory path', () => {
  const actor = makeActor('frog')
  const body = actor.root.getObjectByProperty('isSkinnedMesh', true) as T.SkinnedMesh
  const crown = dress(body, 'frog', 'crown')
  const chef = dress(body, 'frog', 'chef')
  const cape = dress(body, 'frog', 'cape')
  assert(crown.material.metalness > chef.material.metalness)
  assert(crown.material.roughness < chef.material.roughness)
  assert(cape.material.vertexColors)
  assert(cape.geometry.attributes.color.array.some((value) => value > 1))
  for (const piece of [crown, chef, cape]) piece.material.dispose()
  actor.dispose()
})
