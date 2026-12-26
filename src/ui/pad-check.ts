import { tx } from '../i18n.ts'
import { prefs, savePrefs } from '../prefs.ts'
import { glyphs, menuKeys, single, type PadLayout } from './control/pad.ts'
import type { PadFrame } from './control/pad-driver.ts'
import { promptBox } from './dialog.ts'
import { padGuide, padName } from './pad-guide.ts'

const tr = (tw: string, en: string, cn: string) => tx(prefs.lang, tw, en, cn)
const testLabel = () => tr('測試按鍵', 'Test inputs', '测试按键')

// Use the very same sample as combat, including Joy-Con rotation and
// pairing. The browser IDs stay local and never enter markup or storage.
function labels(layout: PadLayout) {
  const g = glyphs(layout)
  if (single(layout))
    return [
      g.attack,
      g.q,
      g.e,
      g.r,
      'SL',
      'SR',
      layout === 'left' ? 'L' : 'R',
      layout === 'left' ? 'ZL' : 'ZR',
      '',
      layout === 'left' ? '−' : '+',
      g.quickBuy2,
    ]
  const [trigger, bottom] = g.attack.split(' / ')
  return [
    bottom,
    g.cancel,
    g.last,
    g.push,
    g.e,
    g.q,
    g.r,
    trigger,
    g.quickBuy1,
    g.shop,
    g.quickBuy2,
    g.board,
    g.spell,
    g.heal,
    g.recall,
    g.active,
  ]
}

export class PadCheck {
  readonly panel: HTMLDialogElement
  private showing = false
  private identity = ''
  private switcher!: HTMLButtonElement
  private sticks: HTMLElement[] = []
  private caps: HTMLElement[] = []
  constructor(pad: PadFrame) {
    this.panel = promptBox(padName(pad.layout, pad.devices[0].id), '', 'pad-guide')
    this.paint(pad)
  }
  private render(pad: PadFrame) {
    this.identity = pad.identity
    const title = padName(pad.layout, pad.devices[0].id)
    this.panel.querySelector('h2')!.textContent = title
    this.panel.setAttribute('aria-label', title)
    const body = this.panel.querySelector('section')!
    const g = glyphs(pad.layout)
    const back = tr('按鍵指南', 'Button guide', '按键指南')
    const movement = tr('移動', 'Move', '移动')
    const aim = tr('瞄準', 'Aim', '瞄准')
    const stick = (label: string) =>
      '<div><span class="pad-orbit"><i></i></span><span>' + label + '</span></div>'
    const description = pad.devices
      .map(
        (d) =>
          (d.mapping === 'standard' ? 'Standard' : 'HID') +
          ' · ' +
          d.axes.length +
          ' ' +
          tr('軸', 'axes', '轴') +
          ' / ' +
          d.buttons.length +
          ' ' +
          tr('鍵', 'buttons', '键'),
      )
      .join(' + ')
    const exit = tr('一起按可返回指南。', 'Press together to return to the guide.', '一起按可返回指南。')
    const swap =
      pad.layout === 'left' || pad.layout === 'sony'
        ? ''
        : '<button class="ui-action" data-pad-xy aria-pressed="' +
          prefs.swapXY +
          '">' +
          tr('對調 X / Y', 'Swap X / Y', '对调 X / Y') +
          '</button>'
    body.innerHTML =
      '<div class="pad-check-actions"><button class="ui-action" data-pad-check></button>' +
      swap +
      '</div><div data-pad-manual>' +
      padGuide(pad.layout) +
      '</div>' +
      '<div data-pad-lab hidden><div class="pad-check-live"><div class="pad-axes">' +
      (single(pad.layout) ? stick(movement + ' / ' + aim) : stick(movement) + stick(aim)) +
      '</div><div class="pad-caps">' +
      labels(pad.layout)
        .map((key, i) => (key ? '<kbd data-pad-button="' + i + '">' + key + '</kbd>' : ''))
        .join('') +
      '</div></div><p class="pad-description">' +
      description +
      '</p><p class="pad-note"><kbd>' +
      g.ok +
      '</kbd> + <kbd>' +
      g.back +
      '</kbd> ' +
      exit +
      '</p></div>'
    this.sticks = [...body.querySelectorAll<HTMLElement>('.pad-orbit i')]
    this.caps = [...body.querySelectorAll<HTMLElement>('[data-pad-button]')]
    this.switcher = body.querySelector('[data-pad-check]')!
    const toggle = body.querySelector<HTMLButtonElement>('[data-pad-xy]')
    if (toggle)
      toggle.onclick = () => {
        prefs.swapXY = !prefs.swapXY
        toggle.setAttribute('aria-pressed', String(prefs.swapXY))
        savePrefs()
      }
    const change = () => {
      this.switcher.setAttribute('aria-pressed', String(this.showing))
      this.switcher.innerHTML = this.showing ? back : '<kbd>' + g.order + '</kbd> ' + testLabel()
      body.querySelector<HTMLElement>('[data-pad-manual]')!.hidden = this.showing
      body.querySelector<HTMLElement>('[data-pad-lab]')!.hidden = !this.showing
      body.scrollTop = 0
    }
    this.switcher.onclick = () => {
      this.showing = !this.showing
      change()
    }
    change()
  }
  paint(pad: PadFrame) {
    if (this.identity !== pad.identity) this.render(pad)
    const keys = menuKeys(pad.layout)
    if (!this.showing) {
      if (pad.pressed.has(keys.order)) this.switcher.click()
      return this.showing
    }
    if (pad.held.has(keys.ok) && pad.held.has(keys.back)) {
      this.switcher.click()
      return true
    }
    this.sticks.forEach((stick, i) => {
      const pos = i ? pad.right : pad.left
      const offset =
        'translate(' + Math.round((pos?.x ?? 0) * 128) + '%,' + Math.round((pos?.y ?? 0) * 128) + '%)'
      if (stick.style.transform !== offset) stick.style.transform = offset
    })
    for (const cap of this.caps)
      cap.classList.toggle('is-pressed', pad.held.has(Number(cap.dataset.padButton)))
    return true
  }
}
