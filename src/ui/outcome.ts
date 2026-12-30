import { tx } from '../i18n.ts'
import type { Report } from '../meta/report.ts'
import { awardBadges } from './awards.ts'
import { bindCard, cardButton } from './share-card.ts'
import { mountTeammates } from './friends.ts'
import type { Lang } from '../sim/types.ts'
import './outcome.css'

// Two leaves cradle the cut stone. On defeat the leaves dip and the top
// of the stone shears off along the facets.
const crest = (won: boolean) => `<svg viewBox="-320 0 640 128" aria-hidden="true" fill="none">
  <defs>
    <linearGradient id="outcome-rim" x2="0" y2="1">
      <stop stop-color="#fffce2"/><stop offset=".35" stop-color="var(--foil)"/>
      <stop offset=".64" stop-color="var(--bronze)"/><stop offset=".8" stop-color="var(--foil)"/>
      <stop offset="1" stop-color="#fff6c6"/>
    </linearGradient>
    <linearGradient id="outcome-gem" x2=".3" y2="1">
      <stop stop-color="#fffbea"/><stop offset=".33" stop-color="var(--glint)"/>
      <stop offset=".65" stop-color="var(--jewel)"/><stop offset="1" stop-color="var(--shade)"/>
    </linearGradient>
    <path id="outcome-star" d="M0-14Q1-1 11 0Q1 1 0 14Q-1 1-11 0Q-1-1 0-14" fill="#fffad6"/>
    <g id="outcome-leaf">
      <path d="M11 19A52 52 0 0 1 52 66M33 22L43 32M63 52L113 21M76 54L161 27"
        stroke="var(--foil)" stroke-width="1.5"/>
      <path d="M28 56 64 16 51 59 104 9 82 59Z" fill="url(#outcome-gem)" stroke="var(--foil)" stroke-width="2"/>
      <path d="M64 16 41 60 28 56M104 9 69 59 51 59" fill="#fffad6" opacity=".55"/>
      <g transform="rotate(${won ? 0 : 8} 45 80)">
        <path d="M65 65Q182 62 314 28L271 45 277 37M109 86 254 71 227 78M136 104 194 96"
          stroke="var(--foil)" stroke-width="1.5"/>
        <path d="M38 100Q74 50 135 50Q196 50 259 19Q222 64 106 75L177 74Q135 107 38 100Z"
          fill="var(--shade)" stroke="url(#outcome-rim)" stroke-width="3"/>
        <path d="M52 88Q77 56 135 55Q196 54 234 35Q209 52 146 62Q90 66 52 88"
          fill="url(#outcome-gem)"/>
        <path d="M47 93Q79 72 142 67Q203 61 244 35Q207 68 121 76L169 78Q134 84 92 84ZM71 99Q126 96 153 88Q127 104 71 99"
          fill="url(#outcome-rim)"/>
        <path d="M177 35 191 26 203 26 189 33ZM264 66 280 60 290 62 275 68Z" fill="var(--glint)"/>
        <use href="#outcome-star" transform="translate(215 51) scale(.8)"/>
      </g>
      <path d="M0 120Q29 107 37 80Q59 51 94 49Q66 65 62 86L120 66Q90 110 19 113L0 125Z"
        fill="url(#outcome-rim)" stroke="#fff4c3" stroke-width="1.4"/>
      <path d="M19 110Q44 95 51 73L72 58Q59 74 55 93L105 75Q79 103 19 110" fill="var(--shade)"/>
      <path d="M39 105 92 82Q76 96 39 105M43 86 64 34 36 61Z" fill="url(#outcome-gem)"/>
    </g>
  </defs>
  <use href="#outcome-leaf"/><use href="#outcome-leaf" transform="scale(-1 1)"/>
  <g transform="${won ? 'translate(0)' : 'translate(-6 -9) rotate(-7 0 60)'}">
    <path d="M-35 60 0 5 35 60 5 51 11 67-10 56Z" fill="url(#outcome-gem)"/>
    <path d="M-35 60 0 5 35 60" stroke="url(#outcome-rim)" stroke-width="4"/>
    <path d="M-31 57 0 9-11 54Z" fill="#fffce4"/>
    <path d="M0 9 30 55 4 47Z" fill="var(--jewel)"/>
  </g>
  <path d="M-35 60-10 56 11 67 5 51 35 60 0 119Z" fill="url(#outcome-gem)"/>
  <path d="M-35 59 0 119 35 59" stroke="url(#outcome-rim)" stroke-width="4"/>
  <path d="M-32 61-10 57 0 114ZM7 54 31 61 0 114 13 68Z" fill="var(--shade)" opacity=".66"/>
  <path d="M-8 59 10 69 0 109Z" fill="var(--glint)"/>
  <use href="#outcome-star" transform="translate(-9 55) scale(1.25)"/>
</svg>`

export function showOutcome(
  host: HTMLElement, lang: Lang, won: boolean, confirm: () => void, again: () => void, resultKey?: string,
  result?: Report,
): () => void {
  const overlay = host.ownerDocument.createElement('section')
  overlay.dataset.outcome = won ? 'win' : 'loss'
  overlay.lang = tx(lang, 'zh-Hant', 'en', 'zh-Hans')
  overlay.setAttribute('role', 'dialog')
  overlay.setAttribute('aria-modal', 'true')
  overlay.setAttribute('aria-labelledby', 'outcome-title')
  const title = won ? tx(lang, '勝利', 'VICTORY', '胜利') : tx(lang, '敗北', 'DEFEAT', '败北')
  overlay.innerHTML = `<header>${crest(won)}<h1 id="outcome-title">${title}</h1></header>
    <footer>
      ${result ? awardBadges(lang, result.me, 'full') : ''}
      <div class="outcome-actions">
        <button type="button" class="ui-btn ui-btn--secondary" data-rematch>${tx(lang, '再來一局', 'Play Again', '再来一局')}</button>
        ${result ? cardButton(lang) : ''}
        <button type="button" data-continue>${tx(lang, '繼續', 'Continue', '继续')}</button>
      </div>
    </footer>`
  const button = overlay.querySelector<HTMLButtonElement>('[data-continue]')!
  const rematch = overlay.querySelector<HTMLButtonElement>('[data-rematch]')!
  button.addEventListener('click', confirm)
  rematch.addEventListener('click', again)
  host.append(overlay)
  if (result) bindCard(overlay, result, lang)
  const stop = resultKey ? mountTeammates(overlay.querySelector('footer')!, lang, resultKey) : undefined
  button.focus({ preventScroll: true })
  return () => {
    button.removeEventListener('click', confirm)
    rematch.removeEventListener('click', again)
    stop?.()
    overlay.remove()
  }
}
