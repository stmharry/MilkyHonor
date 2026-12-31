import type { GameEvent } from './types.ts'

// Events roll across several snapshots. Only the first appearance of an
// instant relocation can break a segment, even when the jump was very short.
export function resetTeleports<T>(tracks: Map<number, T>, events: GameEvent[], through: number, localId = 0) {
  let local: GameEvent | undefined
  for (let i = events.length - 1; i >= 0 && events[i].id > through; i--) {
    const e = events[i]
    let id: number
    if (e.type === 'respawn')
      id = e.target || e.source // Includes recall and an ally's egg revive.
    else if (e.type === 'spell' && e.tag === 'flash') id = e.source
    else if (
      e.type === 'effect' &&
      (e.tag === 'cat-shadow' || e.tag === 'sigma-step' || e.tag === 'veil-execute' || e.tag === 'tea-swap')
    ) {
      id = e.source
      if (e.tag === 'tea-swap') tracks.delete(e.target)
    } else continue
    tracks.delete(id)
    if (id === localId) local ??= e
  }
  return { through: Math.max(through, events.at(-1)?.id ?? 0), local }
}
