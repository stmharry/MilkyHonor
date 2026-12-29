import { tr, tx } from '../i18n.ts'
import { prefs } from '../prefs.ts'
import { pool } from '../release.ts'
import { heroes } from '../sim/heroes.ts'
import type { HeroId } from '../sim/types.ts'
import { portrait, roles } from './words.ts'
import './hero-carousel.css'

const wrap = (index: number) => ((index % pool.length) + pool.length) % pool.length
const half = Math.floor(pool.length / 2)
const distance = (index: number, from: number) => wrap(index - from + half) - half

// At most four neighbours on either side. Keep another four behind the
// mask so tapping the farthest one never exposes a blank end of the row.
export function heroCarousel() {
  const slots = Array.from({ length: 17 }, (_, i) => {
    const step = i - 8
    return `<button type="button" data-step="${step}" style="--step:${step}" tabindex="${step ? -1 : 0}" aria-pressed="${!step}">
      <span class="hero-medallion"><img draggable="false" alt=""></span>
    </button>`
  })
  return `<section class="hero-carousel" data-hero-scrub aria-label="${tx(prefs.lang, '英雄', 'Heroes')}">
    <div class="hero-reel">${slots.join('')}</div>
  </section>`
}

export function bindHeroCarousel(
  host: HTMLElement,
  initial: HeroId,
  preview: (id: HeroId) => void,
  select: (id: HeroId, direction: number) => void,
) {
  const root = host.querySelector<HTMLElement>('.hero-carousel')!
  const reel = root.querySelector<HTMLElement>('.hero-reel')!
  const slots = [...reel.querySelectorAll('button')].map((button) => ({
    button,
    step: Number(button.dataset.step),
    image: button.querySelector('img')!,
  }))
  const center = reel.querySelector<HTMLButtonElement>('[data-step="0"]')!
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const controller = new AbortController()
  const { signal } = controller
  let saved = pool.indexOf(initial)
  let active = -1
  let offset = 0
  let snap: Animation | undefined
  let wheel: number | undefined
  let drag:
    { pointer: number; target: Element; x: number; y: number; pitch: number; moved: boolean } | undefined
  let suppressClick = false

  // Buttons own their positions and focus. Only rebind their artwork when
  // crossing a half-step, keeping the fractional movement continuous.
  function position(index: number, shift: number) {
    offset = shift
    reel.style.setProperty('--reel-offset', String(shift))
    if (index === active) return
    active = index
    for (const { button, image, step } of slots) {
      const id = pool[wrap(active + step)]
      const hero = heroes[id]
      button.dataset.reelHero = id
      button.setAttribute('aria-label', tr(prefs.lang, hero.name) + ' · ' + tr(prefs.lang, roles[hero.role]))
      button.style.setProperty('--team', hero.color)
      image.src = portrait(id)
    }
  }
  position(saved, 0)
  // The live layout width preserves fractional pixels and excludes press transforms.
  const layout = getComputedStyle(reel)
  const slotCount = () => Number(layout.getPropertyValue('--count'))
  const slotPitch = () => parseFloat(layout.width) / slotCount()

  // The extra slots only supply artwork while the reel is sliding.
  const visibleSlots = new ResizeObserver(() => {
    const count = slotCount()
    for (const { button, step } of slots)
      if (Math.abs(step) * 2 < count) button.removeAttribute('aria-hidden')
      else button.setAttribute('aria-hidden', 'true')
  })
  visibleSlots.observe(reel)

  function release() {
    clearTimeout(wheel)
    wheel = undefined
    if (!drag) return
    const { target, pointer } = drag
    drag = undefined
    root.classList.remove('is-scrubbing')
    if (target.hasPointerCapture(pointer)) target.releasePointerCapture(pointer)
  }

  function sync(id: HeroId) {
    release()
    const index = pool.indexOf(id)
    const start = distance(index, active) + offset
    saved = index
    snap?.cancel()
    position(index, 0)
    if (!start || Math.abs(start) > 4 || reduced.matches) return
    snap = reel.animate([{ '--reel-offset': start }, { '--reel-offset': 0 }], {
      duration: Math.min(260, 140 + Math.abs(start) * 36),
      easing: 'cubic-bezier(.18,.72,.24,1)',
    })
  }

  function cancel() {
    if (!drag && wheel === undefined) return
    suppressClick = true
    const restore = saved !== active
    sync(pool[saved])
    if (restore) preview(pool[saved])
  }

  function move(value: number) {
    const nearest = Math.round(value)
    const index = wrap(nearest)
    const changed = active !== index
    position(index, nearest - value)
    if (changed) preview(pool[index])
  }

  function commit() {
    if (saved === active) sync(pool[saved])
    else select(pool[active], Math.sign(distance(active, saved)))
  }

  function track(e: PointerEvent) {
    if (!drag || drag.pointer !== e.pointerId) return
    const dx = e.clientX - drag.x
    const dy = Math.abs(e.clientY - drag.y)
    if (dy >= 7 && dy >= Math.abs(dx)) return cancel()
    if (!drag.moved) {
      if (Math.abs(dx) < 7) return
      drag.moved = suppressClick = true
      root.classList.add('is-scrubbing')
    }
    move(saved - dx / drag.pitch)
  }

  window.addEventListener(
    'pointerdown',
    (e) => {
      if (drag) return cancel()
      if (wheel !== undefined) commit()
      if (!(e.target instanceof Element) || !root.contains(e.target) || !e.isPrimary || e.button !== 0) return
      suppressClick = false
      snap?.cancel()
      const pitch = slotPitch()
      if (!pitch) return
      // Keep the native click target on taps, even with explicit capture.
      e.target.setPointerCapture(e.pointerId)
      drag = { pointer: e.pointerId, target: e.target, x: e.clientX, y: e.clientY, pitch, moved: false }
    },
    { capture: true, signal },
  )
  root.addEventListener('pointermove', track, { signal })
  root.addEventListener(
    'pointerup',
    (e) => {
      track(e)
      if (drag?.pointer !== e.pointerId) return
      if (drag.moved) commit()
      else release()
    },
    { signal },
  )
  for (const type of ['pointercancel', 'lostpointercapture'] as const) {
    root.addEventListener(
      type,
      (e) => {
        if (drag?.pointer === e.pointerId) cancel()
      },
      { signal },
    )
  }
  window.addEventListener('blur', cancel, { signal })
  window.addEventListener('resize', cancel, { signal })
  document.addEventListener('visibilitychange', cancel, { signal })
  root.addEventListener(
    'click',
    (e) => {
      if (suppressClick && e.detail) {
        e.stopPropagation()
        return
      }
      const button = e.target instanceof Element && e.target.closest('button')
      if (!button || drag) return
      const step = Number(button.dataset.step)
      select(pool[wrap(active + step)], Math.sign(step))
      if (document.activeElement === button) center.focus({ preventScroll: true })
    },
    { signal },
  )
  root.addEventListener(
    'wheel',
    (e) => {
      if (drag || e.ctrlKey) return
      const dx = e.deltaX || (e.shiftKey ? e.deltaY : 0)
      if (!dx) return
      e.preventDefault()
      snap?.cancel()
      const pitch = slotPitch()
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? reel.clientWidth : 1
      if (!pitch) return
      move(active - offset + (dx * unit) / pitch)
      clearTimeout(wheel)
      wheel = window.setTimeout(commit, 140)
    },
    { passive: false, signal },
  )

  return {
    sync,
    dispose() {
      controller.abort()
      visibleSlots.disconnect()
      snap?.cancel()
      release()
    },
  }
}
