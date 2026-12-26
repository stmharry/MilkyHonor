import * as THREE from 'three'
import type { Arena, Circle } from '../../sim/types.ts'

// Retain one CPU canvas per mode. Only the current floor keeps its texture
// pair between matches. A mode switch releases old GPU storage as soon as
// its last battle leaves, even when a broadcast overlaps a transition.
type Maps = { map: THREE.CanvasTexture; companion: THREE.CanvasTexture; users: number }
type Plate = { key: string; canvas: HTMLCanvasElement; maps?: Maps }
const floors = new Map<Arena['mode'], Plate>()
let current: Plate | undefined

function releaseInactive(plate?: Plate) {
  if (!plate?.maps || plate === current || plate.maps.users) return
  plate.maps.map.dispose()
  plate.maps.companion.dispose()
  plate.maps = undefined
}

export function floorCanvas(
  arena: Arena,
  islands: Circle[],
  resolution: number | 'inlay',
  paint: () => HTMLCanvasElement,
) {
  // Room snapshots may provide equal layouts without sharing their identity.
  const key = JSON.stringify([arena, islands, resolution])
  let next = floors.get(arena.mode)
  if (next?.key !== key) {
    next = { key, canvas: paint() }
    floors.set(arena.mode, next)
  }
  if (next !== current) {
    const previous = current
    current = next
    releaseInactive(previous)
  }
  return next.canvas
}

if (typeof window !== 'undefined') {
  // Let phones reclaim dormant maps on backgrounding. Keep the active match
  // intact if the page is going into the browser's back-forward cache.
  const trim = () => {
    for (const [mode, plate] of floors) {
      if (plate !== current) {
        releaseInactive(plate)
        floors.delete(mode)
      }
    }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) trim()
  })
  window.addEventListener('pagehide', (event) => {
    if (!event.persisted) current = undefined
    trim()
  })
}

export function floorMaps(canvas: HTMLCanvasElement, companion: () => THREE.CanvasTexture) {
  const entry = current?.canvas === canvas ? current : undefined
  let maps = entry?.maps
  if (!maps) {
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    // The orthographic play camera sees the floor near or above native
    // resolution. Avoid building and storing a full mip chain at kickoff.
    map.generateMipmaps = false
    map.minFilter = THREE.LinearFilter
    maps = { map, companion: companion(), users: 0 }
    if (entry) entry.maps = maps
  }
  const pair = maps
  pair.users++
  let released = false
  return {
    map: pair.map,
    companion: pair.companion,
    release() {
      if (released) return
      released = true
      pair.users--
      if (entry) releaseInactive(entry)
      else {
        pair.map.dispose()
        pair.companion.dispose()
      }
    },
  }
}
