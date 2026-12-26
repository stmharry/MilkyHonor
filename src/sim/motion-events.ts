import type { GameEvent } from './types.ts'

// Both local and online presentation receive a rolling, visibility-filtered
// event list. Only the first sample of a teleport breaks a walking segment.
export function resetFlashes<T>(tracks: Map<number, T>, events: GameEvent[], through: number) {
  for (let i = events.length - 1; i >= 0 && events[i].id > through; i--) {
    const event = events[i]
    if (event.type === 'spell' && event.tag === 'flash') tracks.delete(event.source)
  }
  return Math.max(through, events.at(-1)?.id ?? 0)
}
