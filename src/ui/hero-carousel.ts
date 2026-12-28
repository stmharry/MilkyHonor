import { tr, tx } from '../i18n.ts'
import { prefs } from '../prefs.ts'
import { pool } from '../release.ts'
import { heroes } from '../sim/heroes.ts'
import type { HeroId } from '../sim/types.ts'
import { portrait, roles } from './words.ts'
import './hero-carousel.css'

const wrap = (index: number) => ((index % pool.length) + pool.length) % pool.length
const half = Math.floor(pool.length / 2)
const slot = (index: number, center: number) => wrap(index - center + half) - half

function medallion(id: HeroId) {
  return `<span class="hero-medallion" style="--team:${heroes[id].color}"><img draggable="false" src="${portrait(id)}" alt=""></span>`
}

export function heroCarousel(id: HeroId): string {
  const center = pool.indexOf(id)
  const { lang } = prefs
  const peek = (step: number) => {
    const adjacent = pool[wrap(center + step)]
    const hero = heroes[adjacent]
    const action = step < 0 ? tx(lang, '上一位', 'Previous') : tx(lang, '下一位', 'Next')
    const label = `${action} · ${tr(lang, hero.name)} · ${tr(lang, roles[hero.role])}`
    return `<button type="button" class="hero-peek" data-step="${step}" aria-label="${label}" title="${label}">${medallion(adjacent)}</button>`
  }
  const portraits = pool
    .map((hero, i) => `<span style="--slot:${slot(i, center)}">${medallion(hero)}</span>`)
    .join('')
  return `<section class="hero-carousel" aria-label="${tx(lang, '英雄', 'Heroes')}">
    ${peek(-1)}${peek(1)}
    <div data-hero-scrub aria-hidden="true">
      <div class="scrollcast">
        <b>${tr(lang, heroes[id].name)}</b>
        <div class="hero-reel">${portraits}</div>
      </div>
    </div>
  </section>`
}

export function bindHeroCarousel(
  host: HTMLElement,
  id: HeroId,
  select: (id: HeroId, direction: number) => void,
): () => void {
  const root = host.querySelector<HTMLElement>('.hero-carousel')!
  const scrub = root.querySelector<HTMLElement>('[data-hero-scrub]')!
  const reel = scrub.querySelector<HTMLElement>('.hero-reel')!
  const name = scrub.querySelector('b')!
  const portraits = Array.from(reel.querySelectorAll<HTMLElement>(':scope > span'))
  const origin = pool.indexOf(id)
  let center = origin
  let drag: { pointer: number; x: number; y: number; pitch: number; active: boolean } | undefined
  const controller = new AbortController()
  const { signal } = controller

  function position(index: number, shift: number) {
    // Recycle only at the far edges. Between stops, move one composited track.
    if (index !== center) {
      center = index
      portraits.forEach((node, i) => node.style.setProperty('--slot', String(slot(i, center))))
      name.textContent = tr(prefs.lang, heroes[pool[center]].name)
    }
    reel.style.transform = `translateX(${shift}px)`
  }

  function stopFade() {
    scrub.getAnimations({ subtree: true }).forEach((animation) => animation.cancel())
  }

  function cancel() {
    if (!drag) return
    const { pointer } = drag
    drag = undefined
    if (scrub.hasPointerCapture(pointer)) scrub.releasePointerCapture(pointer)
    root.classList.remove('is-scrubbing')
  }

  function track(e: PointerEvent) {
    if (!drag || drag.pointer !== e.pointerId) return
    const dx = e.clientX - drag.x
    if (!drag.active) {
      const dy = Math.abs(e.clientY - drag.y)
      if (Math.max(Math.abs(dx), dy) < 7) return
      if (dy >= Math.abs(dx)) return cancel()
      stopFade()
      drag.active = true
      root.classList.add('is-scrubbing')
    }
    const steps = -Math.sign(dx) * Math.round(Math.abs(dx) / drag.pitch)
    const shift = dx + steps * drag.pitch
    position(wrap(origin + steps), shift)
    return { steps, shift }
  }

  // A second contact anywhere on the stage invalidates the whole gesture.
  window.addEventListener(
    'pointerdown',
    (e) => {
      if (drag) return cancel()
      if (e.target !== scrub || !e.isPrimary || e.button !== 0) return
      const pitch = reel.getBoundingClientRect().width
      if (!pitch) return
      scrub.setPointerCapture(e.pointerId)
      drag = { pointer: e.pointerId, x: e.clientX, y: e.clientY, pitch, active: false }
    },
    { capture: true, signal },
  )
  window.addEventListener('blur', cancel, { signal })
  window.addEventListener('resize', cancel, { signal })
  scrub.addEventListener('pointermove', track, { signal })
  for (const type of ['pointercancel', 'lostpointercapture'] as const) {
    scrub.addEventListener(
      type,
      (e) => {
        if (drag?.pointer === e.pointerId) cancel()
      },
      { signal },
    )
  }
  scrub.addEventListener(
    'pointerup',
    (e) => {
      if (drag?.pointer !== e.pointerId) return
      const end = track(e)
      cancel()
      if (!end) return
      position(center, 0)
      if (center !== origin) select(pool[center], Math.sign(end.steps))

      // Selection redraws Home synchronously. Finish on the replacement strip
      // so audio and the selection stay in the original activation gesture.
      const strip = host.querySelector<HTMLElement>('.hero-carousel .scrollcast')
      if (!strip || matchMedia('(prefers-reduced-motion: reduce)').matches) return
      strip
        .querySelector('.hero-reel')!
        .animate([{ transform: `translateX(${end.shift}px)` }, { transform: 'translateX(0)' }], {
          duration: 115,
          easing: 'ease-out',
        })
      strip.animate([{ opacity: 1 }, { opacity: 1, offset: 0.45 }, { opacity: 0 }], 250)
    },
    { signal },
  )
  return () => {
    controller.abort()
    cancel()
    stopFade()
  }
}
