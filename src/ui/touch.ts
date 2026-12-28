// WebKit can begin text interaction on touchstart even after a canceled
// pointerdown. Keep native editing, scrolling and ordinary button clicks.
const editable = 'input,textarea,[contenteditable]:not([contenteditable=false])'
const active = { passive: false }
type Tap = { x: number; y: number; time: number }
type Press = Tap & { id: number; button: HTMLElement }

function scrollable(target: Element) {
  for (let el: Element | null = target; el && el !== document.body; el = el.parentElement) {
    const style = getComputedStyle(el)
    if (/auto|scroll/.test(style.overflowX) || /auto|scroll/.test(style.overflowY)) return true
  }
  return false
}

export function guardTaps(scene: HTMLElement) {
  // The 3D surface uses the pointer stream. The deck and map cancel their
  // touches at their own roots, so a shop over them can still scroll.
  scene.addEventListener('touchstart', (e) => e.preventDefault(), active)
  let previous: Tap | undefined
  let press: Press | undefined
  const reset = () => {
    previous = press = undefined
  }
  document.addEventListener(
    'touchstart',
    (e) => {
      const last = previous
      reset()
      const el = e.target
      if (e.defaultPrevented || e.touches?.length !== 1 || !(el instanceof Element) || el.closest(editable))
        return
      const { clientX: x, clientY: y, identifier: id } = e.touches[0]
      previous = { x, y, time: e.timeStamp }
      if (!last || e.timeStamp - last.time > 380 || Math.hypot(last.x - x, last.y - y) > 48) return
      if (!e.cancelable || scrollable(el)) return
      e.preventDefault()
      window.getSelection()?.removeAllRanges()
      const button = el.closest<HTMLElement>('button:enabled,a[href]')
      if (button) press = { ...previous, id, button }
    },
    active,
  )
  document.addEventListener('touchcancel', reset, { passive: true })
  document.addEventListener(
    'touchend',
    (e) => {
      const tap = press
      press = undefined
      if (!tap || e.touches.length || e.defaultPrevented) return
      // Canceling touchstart suppresses the compatibility click. Restore a
      // physical click only for a release over the original, live button.
      // detail=1 lets pointer-driven HUD actions consume it exactly once.
      const point = e.changedTouches[0]
      if (!point || point.identifier !== tap.id) return
      e.preventDefault()
      const { clientX, clientY } = point
      const button = tap.button
      if (
        Math.hypot(clientX - tap.x, clientY - tap.y) > 14 ||
        !button.isConnected ||
        button.matches(':disabled')
      )
        return
      if (!button.contains(document.elementFromPoint(clientX, clientY))) return
      button.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, clientX, clientY }),
      )
    },
    active,
  )
}
