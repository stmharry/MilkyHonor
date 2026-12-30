import { tx } from '../i18n.ts'
import type { Report } from '../meta/report.ts'
import type { Lang } from '../sim/types.ts'
import { icon } from './icons.ts'
import { renderMatchCard } from './match-card.ts'
import { sharePng } from './share-png.ts'

// Report, Charts, Teams and account updates can rebuild the same dialog.
// Keep the encoded image with the receipt for only as long as the receipt lives.
const cards = new WeakMap<Report, { lang: Lang; png: Promise<Blob> }>()
const label = (lang: Lang) => tx(lang, '分享戰績卡', 'Share Match Card', '分享战绩卡')

export function cardButton(lang: Lang) {
  return `<button type="button" class="ui-btn ui-btn--secondary" data-share-card disabled aria-busy="true" aria-label="${label(lang)}">${icon('share', 21)}<span>${label(lang)}</span></button>`
}

export function bindCard(host: HTMLElement, report: Report, lang: Lang) {
  const button = host.querySelector<HTMLButtonElement>('[data-share-card]')
  if (!button) return
  const caption = button.querySelector('span')!
  const retry = tx(lang, '重試', 'Retry', '重试')
  const enable = (text: string, click: () => void) => {
    if (!button.isConnected) return
    caption.textContent = text
    button.setAttribute('aria-label', text)
    button.removeAttribute('aria-busy')
    button.onclick = click
    button.disabled = false
  }
  const busy = () => {
    button.disabled = true
    button.setAttribute('aria-busy', 'true')
  }
  function prepare() {
    busy()
    const previous = cards.get(report)
    const png = previous?.lang === lang ? previous.png : renderMatchCard(report, lang)
    cards.set(report, { lang, png })
    png.then((blob) => {
      // iOS consumes the activation if we await rendering inside this tap.
      const share = () => {
        busy()
        const title = tx(lang, '奶蛙榮耀', 'Honor of Naiwa', '奶蛙荣耀')
        sharePng(blob, title, tx(lang, '我的戰績卡', 'My match card', '我的战绩卡')).then(
          () => enable(label(lang), share),
          () => enable(retry, share),
        )
      }
      enable(label(lang), share)
    }, () => {
      if (cards.get(report)?.png === png) cards.delete(report)
      enable(retry, prepare)
    })
  }
  prepare()
}
