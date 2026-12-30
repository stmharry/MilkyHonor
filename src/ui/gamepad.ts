import { rotating } from './orient.ts'
import { watchPage } from './control/foreground.ts'
import type { PadFrame } from './control/pad-driver.ts'
import type { PadUI } from './pad-ui.ts'

// Nobody without a controller should pay the startup cost of the menu,
// profile database or layout guide. The actual driver stays frame-synchronous.
let ui: PadUI | undefined
export const currentPad = (): PadFrame | null => ui?.game ?? null
export const hasMotor = () => ui?.motor ?? false
export const vibratePad = (strength: number, duration: number) => ui?.pulse(strength, duration)

export function watchPads(notice: (message: string) => void, onPress?: () => void) {
  let loading = false,
    next = 0,
    blurred = false,
    reconnect = false
  const probe = () => {
    next = 0
    reconnect = true
  }
  const blur = () => {
    blurred = true
    ui?.reset()
  }
  const focus = () => {
    blurred = false
    probe()
  }
  window.addEventListener('gamepadconnected', probe)
  window.addEventListener('gamepaddisconnected', probe)
  window.addEventListener('blur', blur)
  window.addEventListener('milky-rotate', () => ui?.reset())
  window.addEventListener('focus', focus)
  watchPage((hidden) => {
    ui?.reset()
    blurred = hidden
    if (!hidden) probe()
  })
  return (time: number) => {
    if (blurred || document.hidden || rotating()) {
      if (ui?.game) ui.reset()
      return
    }
    if (ui) {
      ui.tick(time, reconnect)
      reconnect = false
      return
    }
    if (loading || time < next) return
    next = time + 500
    let devices
    try {
      devices = navigator.getGamepads?.()
    } catch {
      return
    }
    if (!devices?.length || !Array.from(devices).some((d) => d?.connected)) return
    loading = true
    void import('./pad-ui.ts')
      .then(
        ({ PadUI }) => {
          ui = new PadUI(notice, onPress)
        },
        () => {
          next = time + 5000
        },
      )
      .finally(() => {
        loading = false
      })
  }
}
