// Keep the choice through reloads without changing another tab's matches.
const key = 'milky-honor.boost.1'
let enabled = false
try {
  enabled = sessionStorage.getItem(key) === '1'
} catch {
  // Storage may be disabled. Keep the in-memory choice for this page.
}

export function armed(): boolean {
  return enabled
}

export function boostTaps(target: 'home' | 'clock') {
  const windowMs = target === 'home' ? 2500 : 2000
  const taps: number[] = []
  return (event: Pick<MouseEvent, 'type' | 'button' | 'timeStamp'>): boolean | undefined => {
    // Secondary touch contacts also send pointerdown, but may never send click.
    if (event.type !== 'pointerdown' || event.button !== 0) return
    const now = event.timeStamp
    while (taps.length && now - taps[0] > windowMs) taps.shift()
    taps.push(now)
    if (taps.length < 5) return
    taps.length = 0
    enabled = !enabled
    try {
      sessionStorage.setItem(key, enabled ? '1' : '0')
    } catch {
      // A blocked write must not prevent a toggle in the current match.
    }
    return enabled
  }
}
